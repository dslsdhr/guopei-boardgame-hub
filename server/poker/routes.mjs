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

const clients = new Map();
let lobbyTick = 1;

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
        // Notify all connected lobby/room SSE clients
        for (const [clientRes, client] of clients) {
          if (client.db !== db || clientRes.writableEnded) continue;
          if (client.roomId) clientRes.write(eventPayload({ roomId: client.roomId, closed: true }));
          else clientRes.write(eventPayload({ lobbyTick: ++lobbyTick }));
        }
        return send({ enabled: enabled(db), activeRooms: activeRoomCount(db), ...resArch });
      } else if (post && await updateAccess(db, data, verify)) {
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
      const creator = (typeof data.actorName === 'string' && data.actorName.trim().slice(0, 32)) || user.name;
      const created = createPokerRoom(db, data, creator);
      publishLobby(db);
      return send({ ...created, room: readRoom(db, created.roomId) }, 201);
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
      if (!post && sub === 'state') {
        return send(readRoom(db, roomId));
      }
      if (!post && sub === 'history') {
        const before = Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER);
        check(Number.isSafeInteger(before), '无效版本号');
        return send(history(db, roomId, before));
      }
      if (post && sub === 'action') {
        const actor = (typeof data.actorName === 'string' && data.actorName.trim().slice(0, 32)) || user.name;
        const result = submitAction(db, roomId, data, actor);
        publishRoom(db, result);
        if (result.closed) return send({ closed: true, roomId });
        return send(readRoom(db, roomId));
      }
    }

    send({ error: '未找到接口' }, 404);
  } catch (err) {
    if (!err.status) console.error('[poker]', err);
    send({ error: err.status ? err.message : '筹码台暂时不可用' }, err.status || 500);
  }
}
