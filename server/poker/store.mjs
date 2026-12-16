import { randomUUID } from 'node:crypto';
import { applyAction, createRoom, assertChipConservation, standings } from './engine.mjs';
import { computePots, requirePoker as check } from './pots.mjs';

export function initPokerTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS poker_room (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, state_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poker_actions (
      version INTEGER PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, session_id TEXT NOT NULL,
      type TEXT NOT NULL, actor TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL,
      before_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS poker_undo ON poker_actions(version) WHERE undone=0 AND type!='undo';
    CREATE TABLE IF NOT EXISTS poker_sessions (
      session_id TEXT PRIMARY KEY, ended_at INTEGER NOT NULL, summary_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poker_access (
      token_hash TEXT PRIMARY KEY, display_name TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
  `);
  db.prepare('INSERT OR IGNORE INTO poker_room VALUES(1,0,?)')
    .run(JSON.stringify(createRoom(randomUUID(),Date.now())));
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

function actions(db, limit, before) {
  return db.prepare(`SELECT version, type, actor, message, created_at AS createdAt, undone, session_id AS sessionId
    FROM poker_actions WHERE version < ? ORDER BY version DESC LIMIT ?`).all(before,limit);
}

export function history(db, before = Number.MAX_SAFE_INTEGER) {
  const sessions = db.prepare('SELECT summary_json FROM poker_sessions ORDER BY ended_at DESC').all()
    .map(row => JSON.parse(row.summary_json));
  return { sessions, actions:actions(db,100,before) };
}

const lastAction = db => db.prepare(`SELECT version FROM poker_actions WHERE undone=0 AND type!='undo'
  ORDER BY version DESC LIMIT 1`).get();

export function readRoom(db) {
  const { version, state_json } = db.prepare('SELECT * FROM poker_room WHERE id=1').get();
  const state = JSON.parse(state_json);
  return { state, version, computedPots:computePots(state.players), recentActions:actions(db,5,version+1),
    conservationCheck:assertChipConservation(state), standings:standings(state), canUndo:!!lastAction(db) };
}

function undoLastAction(db) {
  const last = lastAction(db);
  check(last,'暂无可撤销操作');
  const row = db.prepare('SELECT * FROM poker_actions WHERE version=?').get(last.version);
  const state = JSON.parse(row.before_json);
  db.prepare('UPDATE poker_actions SET undone=1 WHERE version=?').run(last.version);
  if (row.type === 'archive') db.prepare('DELETE FROM poker_sessions WHERE session_id=?').run(state.sessionId);
  return { state, message:'撤销 · ' + row.message };
}

export function submitAction(db, { requestId, expectedVersion, type, payload = {} }, actor) {
  return transaction(db, () => {
    check(typeof requestId === 'string' && requestId.trim() && requestId.length <= 128, '缺少请求标识');
    check(typeof type === 'string' && payload && typeof payload === 'object' && !Array.isArray(payload), '操作格式错误');
    const room = db.prepare('SELECT * FROM poker_room WHERE id=1').get();
    if (db.prepare('SELECT 1 FROM poker_actions WHERE request_id=?').get(requestId)) {
      return { version:room.version, duplicate:true };
    }
    check(room.version === expectedVersion,'牌桌已更新，请核对后重试',409);
    const before = JSON.parse(room.state_json);
    const now = Date.now();
    const result = type === 'undo' ? undoLastAction(db) : applyAction(before,type,payload,{ id:randomUUID(), now });
    if (result.archive) {
      db.prepare('INSERT INTO poker_sessions VALUES(?,?,?)').run(before.sessionId,now,JSON.stringify(result.archive));
    }
    assertChipConservation(result.state);
    const version = room.version + 1;
    db.prepare('UPDATE poker_room SET version=?, state_json=? WHERE id=1').run(version, JSON.stringify(result.state));
    db.prepare(`INSERT INTO poker_actions(version, request_id, session_id, type, actor, message, created_at, before_json)
      VALUES(?,?,?,?,?,?,?,?)`).run(version,requestId,before.sessionId,type,actor,result.message,now,room.state_json);
    return { version };
  });
}
