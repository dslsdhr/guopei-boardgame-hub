import { authenticate, accessKey, enabled, login, logout, updateAccess } from './auth.mjs';
import {
  listRooms,
  createPokerRoom,
  findRoomByCode,
  submitAction,
  history,
  readRoom,
  archiveAllActiveRooms,
  activeRoomCount
} from './store.mjs';
import { requirePoker as check } from './pots.mjs';
import { randomInt, randomUUID } from 'node:crypto';
import { decideBotAction } from './bot.mjs';

const clients = new Map();
const botTimers = new WeakMap();
let lobbyTick = 1;

function cancelBots(db, roomId) {
  const timers = botTimers.get(db);
  if (!timers) return;
  for (const [id,timer] of timers) {
    if (roomId && roomId !== id) continue;
    clearTimeout(timer);
    timers.delete(id);
  }
}

function botTurn(db, roomId) {
  const row = db.prepare("SELECT state_json,version FROM poker_rooms WHERE room_id=? AND mode='online' AND status='active'").get(roomId);
  if (!row) return;
  const state = JSON.parse(row.state_json);
  const bot = state.players.find(p => p.playerId === state.currentActorId && p.isBot);
  if (bot) return { state, bot, expectedVersion:row.version };
}

export function scheduleBotTurn(db, roomId) {
  if (!botTimers.has(db)) botTimers.set(db,new Map());
  const timers = botTimers.get(db);
  if (timers.has(roomId) || !botTurn(db,roomId) || !enabled(db)) return;
  const timer = setTimeout(() => {
    timers.delete(roomId);
    if (!db.isOpen || !enabled(db)) return;
    const turn = botTurn(db,roomId);
    if (!turn) return;
    const { state, bot, expectedVersion } = turn;
    const send = action => submitAction(db, roomId, {
      ...action, requestId:randomUUID(), expectedVersion
    }, bot.name, true);
    try {
      let result;
      try {
        result = send(decideBotAction(state,bot));
      } catch (err) {
        if (err.status !== 400) throw err;
        result = send({ type:bot.streetBet < state.currentBet ? 'fold' : 'check', payload:{ playerId:bot.playerId } });
      }
      publishRoom(db,result);
    } catch (err) {
      if (err.status !== 409) {
        console.error('[poker] AI 行动失败',err);
        return;
      }
    }
    scheduleBotTurn(db,roomId);
  },randomInt(700,1101));
  timers.set(roomId,timer);
  timer.unref();
}

// 同一工具密码可被多人共享。有效会话期间，另一登录不能靠同名接管座位。
function bindOnlineAccess(db,roomId,user,req) {
  db.prepare('INSERT OR REPLACE INTO poker_online_access(room_id,name,token_hash) VALUES(?,?,?)')
    .run(roomId,user.name,accessKey(req));
}

function verifyOnlineAccess(db,roomId,user,req,data) {
  const header = req.headers['x-poker-actor'];
  check(header === undefined || header === encodeURIComponent(user.name),'主站身份已切换，请重新验证',401);
  check(data?.actorName === undefined || data.actorName === user.name,'不可冒用其他玩家身份',403);
  check(user.name !== '社团成员','请使用主站姓名重新验证',401);
  if (!roomId) return;
  const bound = db.prepare(`SELECT b.token_hash,a.expires_at FROM poker_online_access b
    LEFT JOIN poker_access a ON a.token_hash=b.token_hash WHERE b.room_id=? AND b.name=?`).get(roomId,user.name);
  if (bound && bound.token_hash !== accessKey(req)) {
    check(!bound.expires_at || bound.expires_at <= Date.now(),'该姓名已在另一设备入座，请先在原设备退出筹码台登录',403);
    bindOnlineAccess(db,roomId,user,req);
  }
}

const eventPayload = obj => 'data: ' + JSON.stringify(obj) + '\n\n';

function disconnect(db, key) {
  for (const [res, client] of clients) {
    if (client.db === db && (!key || client.key === key)) res.end();
  }
}

function publishLobby(db) {
  lobbyTick++;
  for (const [res, client] of clients) {
    if (client.db !== db || res.writableEnded) continue;
    if (client.expiry <= Date.now()) res.end();
    else if (!client.roomId) res.write(eventPayload({ lobbyTick }));
  }
}

function publishRoom(db, result) {
  if (result.duplicate) return;
  lobbyTick++;
  for (const [res, client] of clients) {
    if (client.db !== db || res.writableEnded) continue;
    if (client.expiry <= Date.now()) {
      res.end();
      continue;
    }
    if (!client.roomId) {
      res.write(eventPayload({ lobbyTick }));
    } else if (client.roomId === result.roomId) {
      res.write(eventPayload({ roomId: result.roomId, version: result.version, closed: !!result.closed }));
    }
  }
}

function subscribe(db, req, res, user, roomId) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  clients.set(res, { db, key: accessKey(req), expiry: user.expiry, roomId: roomId || '' });
  if (roomId) {
    scheduleBotTurn(db,roomId);
    const row = db.prepare("SELECT version FROM poker_rooms WHERE room_id=? AND status='active'").get(roomId);
    res.write(eventPayload({ roomId, version: row ? row.version : -1, closed: !row }));
  } else {
    res.write(eventPayload({ lobbyTick }));
  }
  const timer = setInterval(() => {
    if (!authenticate(db, req)) res.end();
    else res.write(': ping\n\n');
  }, 25000);
  res.on('close', () => {
    clearInterval(timer);
    clients.delete(res);
  });
}

async function readBody(req) {
  check(req.headers['content-type']?.split(';')[0].trim() === 'application/json', '需要 JSON 请求', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 65536, '请求过大', 413);
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); }
  catch { check(false, 'JSON 格式错误'); }
  check(body && typeof body === 'object' && !Array.isArray(body), '请求格式错误');
  return body;
}

export async function handlePokerRequest(req, res, db, verifyAdminReq) {
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const post = req.method === 'POST';
    check(post || req.method === 'GET', '请求方法错误', 405);
    const data = post ? await readBody(req) : null;

    if (path === '/api/admin/poker/config') {
      const verify = () => verifyAdminReq(req);
      check(verify(), '管理会话已失效', 401);
      if (post && data.archiveAll === true) {
        const resArch = archiveAllActiveRooms(db);
        cancelBots(db);
        db.exec('DELETE FROM poker_online_access');
        // Notify all connected lobby/room SSE clients
        for (const [clientRes, client] of clients) {
          if (client.db !== db || clientRes.writableEnded) continue;
          if (client.roomId) clientRes.write(eventPayload({ roomId: client.roomId, closed: true }));
          else clientRes.write(eventPayload({ lobbyTick: ++lobbyTick }));
        }
        return send({ enabled: enabled(db), activeRooms: activeRoomCount(db), ...resArch });
      } else if (post && await updateAccess(db, data, verify)) {
        cancelBots(db);
        disconnect(db);
      }
      return send({ enabled: enabled(db), activeRooms: activeRoomCount(db) });
    }

    const user = authenticate(db, req);
    if (!post && path === '/api/poker/status') {
      return send({ enabled: enabled(db), authenticated: !!user, sessionDisplayName: user?.name || '' });
    }
    if (post && path === '/api/poker/login') {
      const result = await login(db, req, res, data);
      if (accessKey(req)) disconnect(db, accessKey(req));
      return send(result);
    }
    if (post && path === '/api/poker/logout') {
      logout(db, req, res);
      if (accessKey(req)) disconnect(db, accessKey(req));
      return send({ ok: true });
    }

    check(user, '请重新输入筹码台密码', 401);

    // Room Lobby endpoints
    if (!post && path === '/api/poker/rooms') {
      return send(listRooms(db));
    }
    if (post && path === '/api/poker/rooms') {
      const online = data.mode === 'online';
      if (online) verifyOnlineAccess(db,null,user,req,data);
      const creator = online ? user.name : (typeof data.actorName === 'string' && data.actorName.trim().slice(0, 32)) || user.name;
      const created = createPokerRoom(db, data, creator);
      if (online) bindOnlineAccess(db,created.roomId,user,req);
      publishLobby(db);
      return send({ ...created, room: readRoom(db, created.roomId,user.name) }, 201);
    }
    if (post && path === '/api/poker/rooms/join-code') {
      const found = findRoomByCode(db, data.code);
      return send(found);
    }

    // Room-scoped SSE or Lobby SSE
    if (!post && path === '/api/poker/events') {
      const roomId = url.searchParams.get('roomId') || '';
      return subscribe(db, req, res, user, roomId);
    }

    // Room-scoped state / action / history
    const roomMatch = path.match(/^\/api\/poker\/rooms\/([a-zA-Z0-9_-]+)\/(state|action|history)$/);
    if (roomMatch) {
      const [, roomId, sub] = roomMatch;
      const online = db.prepare('SELECT mode FROM poker_rooms WHERE room_id=?').get(roomId)?.mode === 'online';
      if (online) verifyOnlineAccess(db,roomId,user,req,data);
      if (!post && sub === 'state') {
        const room = readRoom(db, roomId,user.name);
        if (online) scheduleBotTurn(db,roomId);
        return send(room);
      }
      if (!post && sub === 'history') {
        const before = Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER);
        check(Number.isSafeInteger(before), '无效版本号');
        return send(history(db, roomId, before));
      }
      if (post && sub === 'action') {
        const actor = online ? user.name : (typeof data.actorName === 'string' && data.actorName.trim().slice(0, 32)) || user.name;
        const result = submitAction(db, roomId, data, actor);
        if (online && !result.duplicate) {
          if (data.type === 'add') bindOnlineAccess(db,roomId,user,req);
          if (result.closed || data.type === 'archive') {
            cancelBots(db,roomId);
            db.prepare('DELETE FROM poker_online_access WHERE room_id=?').run(roomId);
            if (!result.closed) bindOnlineAccess(db,roomId,user,req);
          } else scheduleBotTurn(db,roomId);
        }
        publishRoom(db, result);
        if (result.closed) return send({ closed: true, roomId });
        return send(readRoom(db, roomId,user.name));
      }
    }

    send({ error: '未找到接口' }, 404);
  } catch (err) {
    if (!err.status) console.error('[poker]', err);
    send({ error: err.status ? err.message : '筹码台暂时不可用' }, err.status || 500);
  }
}
