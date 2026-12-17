import { randomUUID, randomInt } from 'node:crypto';
import { applyAction, createRoom, assertChipConservation, standings } from './engine.mjs';
import { computePots, requirePoker as check } from './pots.mjs';
import { applyOnlineAction, createOnlineRoom, sanitizeOnlineState } from './onlineEngine.mjs';

function tableColumns(db, tableName) {
  try {
    return db.prepare(`PRAGMA table_info(${tableName})`).all().map(r => r.name);
  } catch {
    return [];
  }
}

export function initPokerTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS poker_rooms (
      room_id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      creator_name TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'chips',
      version INTEGER NOT NULL DEFAULT 0,
      state_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poker_sessions (
      session_id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL DEFAULT '',
      room_name TEXT NOT NULL DEFAULT '',
      ended_at INTEGER NOT NULL,
      summary_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poker_access (
      token_hash TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poker_online_access (
      room_id TEXT NOT NULL,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      PRIMARY KEY(room_id, name)
    );
  `);

  if (!tableColumns(db, 'poker_rooms').includes('mode')) {
    db.exec("ALTER TABLE poker_rooms ADD COLUMN mode TEXT NOT NULL DEFAULT 'chips'");
  }

  // Safe schema migration if existing DB came from single-room v1
  const sessCols = tableColumns(db, 'poker_sessions');
  if (sessCols.length > 0 && !sessCols.includes('room_id')) {
    try { db.exec("ALTER TABLE poker_sessions ADD COLUMN room_id TEXT NOT NULL DEFAULT ''"); } catch {}
  }
  if (sessCols.length > 0 && !sessCols.includes('room_name')) {
    try { db.exec("ALTER TABLE poker_sessions ADD COLUMN room_name TEXT NOT NULL DEFAULT '默认房间'"); } catch {}
  }

  const actionCols = tableColumns(db, 'poker_actions');
  if (actionCols.length > 0 && !actionCols.includes('room_id')) {
    // Migrate v1 poker_actions (where version was single-room PK) to multi-room table
    db.exec('DROP TABLE IF EXISTS poker_actions_v1_backup');
    db.exec('ALTER TABLE poker_actions RENAME TO poker_actions_v1_backup');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS poker_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      request_id TEXT NOT NULL UNIQUE,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL,
      actor TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      before_json TEXT NOT NULL,
      undone INTEGER NOT NULL DEFAULT 0,
      UNIQUE(room_id, version)
    );
    CREATE INDEX IF NOT EXISTS poker_actions_undo_idx
      ON poker_actions(room_id, version)
      WHERE undone=0 AND type!='undo';
  `);

  // Migrate any non-empty v1 singleton room if present
  try {
    const oldCols = tableColumns(db, 'poker_room');
    const existingRooms = db.prepare('SELECT COUNT(*) AS c FROM poker_rooms').get().c;
    if (oldCols.length > 0 && existingRooms === 0) {
      const oldRoom = db.prepare('SELECT * FROM poker_room WHERE id=1').get();
      if (oldRoom) {
        const parsed = JSON.parse(oldRoom.state_json);
        if (Array.isArray(parsed.players) && parsed.players.length > 0) {
          const now = Date.now();
          db.prepare(`
            INSERT OR IGNORE INTO poker_rooms(room_id, code, name, creator_name, version, state_json, status, created_at, updated_at)
            VALUES(?, ?, ?, ?, ?, ?, 'active', ?, ?)
          `).run('room_legacy_1', '1001', '德州 1 号桌', '', oldRoom.version, oldRoom.state_json, now, now);
        }
      }
    }
  } catch {}
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function generateRoomCode(db) {
  for (let i = 0; i < 40; i++) {
    const code = String(randomInt(1000, 10000));
    if (!db.prepare('SELECT 1 FROM poker_rooms WHERE code=?').get(code)) return code;
  }
  return String(randomInt(100000, 999999));
}

function summarizeRoom(row) {
  const state = JSON.parse(row.state_json);
  const seated = (state.players || []).filter(p => p.status !== 'left');
  const pot = (state.players || []).reduce((sum, p) => sum + (p.handBet || 0), 0);
  return {
    roomId: row.room_id,
    code: row.code,
    name: row.name,
    creatorName: row.creator_name,
    mode: row.mode,
    botCount: seated.filter(p => p.isBot).length,
    humanCount: seated.filter(p => !p.isBot).length,
    version: row.version,
    hand: state.hand || 0,
    street: state.street || null,
    pot,
    config: state.config,
    playerCount: seated.length,
    playerNames: seated.map(p => p.name),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function listRooms(db) {
  const rows = db.prepare(`
    SELECT * FROM poker_rooms
    WHERE status='active'
    ORDER BY updated_at DESC, created_at DESC
  `).all();
  const sessions = db.prepare('SELECT room_id, room_name, summary_json FROM poker_sessions ORDER BY ended_at DESC LIMIT 30').all()
    .map(r => ({ ...JSON.parse(r.summary_json), roomId: r.room_id, roomName: r.room_name || '历史房间' }));
  return { rooms: rows.map(summarizeRoom), sessions };
}

export function createPokerRoom(db, payload = {}, creatorName = '社团成员') {
  return transaction(db, () => {
    const activeCount = db.prepare("SELECT COUNT(*) AS c FROM poker_rooms WHERE status='active'").get().c;
    check(activeCount < 20, '当前活跃房间过多，请先归档不用的房间');

    const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
    const roomName = rawName ? rawName.slice(0, 32) : `德州 ${activeCount + 1} 号桌`;

    const initial = payload.initial !== undefined ? Number(payload.initial) : 500;
    const smallBlind = payload.smallBlind !== undefined ? Number(payload.smallBlind) : 5;
    const bigBlind = payload.bigBlind !== undefined ? Number(payload.bigBlind) : 10;
    const autoBlind = payload.autoBlind !== undefined ? Boolean(payload.autoBlind) : true;
    const allowRebuy = payload.allowRebuy !== undefined ? Boolean(payload.allowRebuy) : true;

    check(Number.isSafeInteger(initial) && initial > 0, '初始筹码须为正整数');
    check(Number.isSafeInteger(smallBlind) && smallBlind > 0, '小盲须为正整数');
    check(Number.isSafeInteger(bigBlind) && bigBlind >= smallBlind, '大盲不能小于小盲');

    const now = Date.now();
    const roomId = 'pk_' + randomUUID().replace(/-/g, '').slice(0, 10);
    const code = generateRoomCode(db);
    const mode = payload.mode ?? 'chips';
    check(mode === 'chips' || mode === 'online', '未知房间模式');
    const online = mode === 'online';
    const create = online ? createOnlineRoom : createRoom;
    let state = create(randomUUID(), now, { initial, smallBlind, bigBlind, autoBlind, allowRebuy });
    let version = 0;

    db.prepare(`
      INSERT INTO poker_rooms(room_id, code, name, creator_name, mode, version, state_json, status, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, 0, ?, 'active', ?, ?)
    `).run(roomId, code, roomName, creatorName, mode, JSON.stringify(state), now, now);

    // Optionally seat creator immediately on room creation
    if (payload.autoJoin !== false && creatorName && creatorName !== '社团成员') {
      const beforeJson = JSON.stringify(state);
      const apply = online ? applyOnlineAction : applyAction;
      const res = apply(state, 'add', { name: creatorName, immediate: false }, { id: randomUUID(), now, actor:creatorName });
      state = res.state;
      version = 1;
      db.prepare('UPDATE poker_rooms SET version=?, state_json=?, updated_at=? WHERE room_id=?')
        .run(version, JSON.stringify(state), now, roomId);
      db.prepare(`
        INSERT INTO poker_actions(room_id, version, request_id, session_id, type, actor, message, created_at, before_json)
        VALUES(?, ?, ?, ?, 'add', ?, ?, ?, ?)
      `).run(roomId, version, 'init_' + randomUUID(), state.sessionId, creatorName, res.message, now, beforeJson);
    }

    return { roomId, code, name: roomName, version };
  });
}

export function findRoomByCode(db, codeInput) {
  const clean = String(codeInput || '').trim();
  check(clean, '请输入房间号');
  const row = db.prepare("SELECT room_id, code, name FROM poker_rooms WHERE status='active' AND (code=? OR room_id=?)")
    .get(clean, clean);
  check(row, '未找到该房间号，请确认房间是否已关闭', 404);
  return { roomId: row.room_id, code: row.code, name: row.name };
}

function actions(db, roomId, limit, before) {
  return db.prepare(`
    SELECT version, type, actor, message, created_at AS createdAt, undone, session_id AS sessionId
    FROM poker_actions
    WHERE room_id=? AND version < ?
    ORDER BY version DESC LIMIT ?
  `).all(roomId, before, limit);
}

export function history(db, roomId, before = Number.MAX_SAFE_INTEGER) {
  const sessions = db.prepare(`
    SELECT room_id, room_name, summary_json
    FROM poker_sessions
    WHERE (? = '' OR room_id = ?)
    ORDER BY ended_at DESC LIMIT 30
  `).all(roomId || '', roomId || '')
    .map(row => ({ ...JSON.parse(row.summary_json), roomId: row.room_id, roomName: row.room_name || '' }));
  return { sessions, actions: roomId ? actions(db, roomId, 100, before) : [] };
}

const lastAction = (db, roomId) => db.prepare(`
  SELECT version FROM poker_actions
  WHERE room_id=? AND undone=0 AND type!='undo'
  ORDER BY version DESC LIMIT 1
`).get(roomId);

export function readRoom(db, roomId, viewerName) {
  const row = db.prepare("SELECT * FROM poker_rooms WHERE room_id=? AND status='active'").get(roomId);
  check(row, '房间不存在或已归档关闭', 404);
  const state = JSON.parse(row.state_json);
  return {
    roomId: row.room_id,
    code: row.code,
    roomName: row.name,
    creatorName: row.creator_name,
    mode: row.mode,
    state: row.mode === 'online' ? sanitizeOnlineState(state, viewerName) : state,
    version: row.version,
    computedPots: computePots(state.players),
    recentActions: actions(db, roomId, 5, row.version + 1),
    conservationCheck: assertChipConservation(state),
    standings: standings(state),
    canUndo: row.mode !== 'online' && !!lastAction(db, roomId)
  };
}

function undoLastAction(db, roomId) {
  const last = lastAction(db, roomId);
  check(last, '暂无可撤销操作');
  const row = db.prepare('SELECT * FROM poker_actions WHERE room_id=? AND version=?').get(roomId, last.version);
  const state = JSON.parse(row.before_json);
  db.prepare('UPDATE poker_actions SET undone=1 WHERE room_id=? AND version=?').run(roomId, last.version);
  if (row.type === 'archive') {
    db.prepare('DELETE FROM poker_sessions WHERE session_id=?').run(state.sessionId);
  }
  return { state, message: '撤销 · ' + row.message };
}

export function submitAction(db, roomId, { requestId, expectedVersion, type, payload = {} }, actor, botTurn = false) {
  return transaction(db, () => {
    check(typeof requestId === 'string' && requestId.trim() && requestId.length <= 128, '缺少请求标识');
    check(typeof type === 'string' && payload && typeof payload === 'object' && !Array.isArray(payload), '操作格式错误');
    const room = db.prepare("SELECT * FROM poker_rooms WHERE room_id=? AND status='active'").get(roomId);
    check(room, '房间不存在或已归档关闭', 404);
    if (db.prepare('SELECT 1 FROM poker_actions WHERE request_id=?').get(requestId)) {
      return { roomId, version: room.version, duplicate: true, closed: false };
    }
    check(room.version === expectedVersion, '牌桌已更新，请核对后重试', 409);
    const before = JSON.parse(room.state_json);
    const now = Date.now();
    const online = room.mode === 'online';
    const ctx = { id:randomUUID(), now, actor, creatorName:room.creator_name, botTurn };

    // Closing an empty room directly without requiring players
    if (type === 'closeRoom') {
      if (online) check(actor === room.creator_name && !botTurn, '仅房主可关闭房间', 403);
      if (before.players.length > 0) {
        const archived = applyAction(before, 'archive', {}, { id: randomUUID(), now });
        if (archived.archive) {
          db.prepare('INSERT INTO poker_sessions(session_id, room_id, room_name, ended_at, summary_json) VALUES(?,?,?,?,?)')
            .run(before.sessionId, roomId, room.name, now, JSON.stringify(archived.archive));
        }
      }
      db.prepare("UPDATE poker_rooms SET status='archived', updated_at=? WHERE room_id=?").run(now, roomId);
      return { roomId, version: room.version + 1, closed: true };
    }

    const result = online ? applyOnlineAction(before, type, payload, ctx) : type === 'undo'
      ? undoLastAction(db, roomId)
      : applyAction(before, type, payload, ctx);
    if (result.archive) {
      db.prepare('INSERT INTO poker_sessions(session_id, room_id, room_name, ended_at, summary_json) VALUES(?,?,?,?,?)')
        .run(before.sessionId, roomId, room.name, now, JSON.stringify(result.archive));
    }
    assertChipConservation(result.state);
    const version = room.version + 1;
    db.prepare('UPDATE poker_rooms SET version=?, state_json=?, updated_at=? WHERE room_id=?')
      .run(version, JSON.stringify(result.state), now, roomId);
    db.prepare(`
      INSERT INTO poker_actions(room_id, version, request_id, session_id, type, actor, message, created_at, before_json)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(roomId, version, requestId, before.sessionId, type, actor, result.message, now, room.state_json);
    return { roomId, version, closed: false };
  });
}

export function archiveAllActiveRooms(db) {
  return transaction(db, () => {
    const active = db.prepare("SELECT * FROM poker_rooms WHERE status='active'").all();
    const now = Date.now();
    for (const room of active) {
      const before = JSON.parse(room.state_json);
      if (before.players && before.players.length > 0) {
        const res = applyAction(before, 'archive', {}, { id: randomUUID(), now });
        if (res.archive) {
          db.prepare('INSERT OR IGNORE INTO poker_sessions(session_id, room_id, room_name, ended_at, summary_json) VALUES(?,?,?,?,?)')
            .run(before.sessionId, room.room_id, room.name, now, JSON.stringify(res.archive));
        }
      }
      db.prepare("UPDATE poker_rooms SET status='archived', updated_at=? WHERE room_id=?").run(now, room.room_id);
    }
    return { archivedCount: active.length };
  });
}

export function activeRoomCount(db) {
  return db.prepare("SELECT COUNT(*) AS c FROM poker_rooms WHERE status='active'").get().c;
}
