import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { initPokerTables } from './poker/store.mjs';
import { ensurePokerDefaults } from './poker/auth.mjs';
import { initQuizTables } from './quiz/store.mjs';
import { fileURLToPath } from 'node:url';
import { parseExcelBuffer } from './excelSync.mjs';
import { ensureGameCover, getDefaultCoverByCategory } from './coverSearch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'boardgame_hub.sqlite');
const SEED_XLSX_PATH = path.join(DATA_DIR, 'seed.xlsx');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '普通成员',
    preferred_category TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(class_name, name)
  );

  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seq INTEGER,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    sub_category TEXT NOT NULL DEFAULT '',
    min_players INTEGER NOT NULL DEFAULT 2,
    max_players INTEGER NOT NULL DEFAULT 4,
    duration_text TEXT NOT NULL DEFAULT '60-120分钟',
    lock_hours INTEGER NOT NULL DEFAULT 2,
    source_type TEXT NOT NULL DEFAULT '经费购买',
    holder TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '已入库',
    is_available INTEGER NOT NULL DEFAULT 1,
    stock_count INTEGER NOT NULL DEFAULT 1,
    cover_url TEXT NOT NULL DEFAULT '/covers/cat_euro.jpg',
    notes TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tables_room (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_key TEXT NOT NULL,
    play_date TEXT NOT NULL,
    start_hour INTEGER NOT NULL,
    end_hour INTEGER NOT NULL,
    lock_hours INTEGER NOT NULL DEFAULT 2,
    category TEXT NOT NULL,
    game_id INTEGER,
    game_name TEXT NOT NULL,
    cover_url TEXT NOT NULL,
    game_source TEXT NOT NULL,
    source_provider TEXT NOT NULL DEFAULT '',
    min_players INTEGER NOT NULL DEFAULT 2,
    max_players INTEGER NOT NULL DEFAULT 4,
    mahjong_rule TEXT NOT NULL DEFAULT '',
    poker_variant TEXT NOT NULL DEFAULT '',
    special_role_title TEXT NOT NULL DEFAULT '',
    special_role_member_id INTEGER,
    special_role_name TEXT NOT NULL DEFAULT '',
    special_role_class TEXT NOT NULL DEFAULT '',
    special_role_seated INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    creator_member_id INTEGER NOT NULL,
    creator_name TEXT NOT NULL,
    creator_class TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    close_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS table_players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER NOT NULL,
    member_id INTEGER NOT NULL,
    member_name TEXT NOT NULL,
    member_class TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    FOREIGN KEY(table_id) REFERENCES tables_room(id) ON DELETE CASCADE,
    UNIQUE(table_id, member_id)
  );

  CREATE INDEX IF NOT EXISTS idx_tables_week ON tables_room(week_key, play_date, start_hour);
  CREATE INDEX IF NOT EXISTS idx_players_table ON table_players(table_id);

  CREATE TABLE IF NOT EXISTS forum_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tag TEXT NOT NULL DEFAULT '闲聊水贴',
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    author_member_id INTEGER NOT NULL,
    author_name TEXT NOT NULL,
    author_class TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT '普通成员',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    reply_count INTEGER NOT NULL DEFAULT 0,
    last_reply_author TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_activity_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS forum_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    author_member_id INTEGER NOT NULL,
    author_name TEXT NOT NULL,
    author_class TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT '普通成员',
    reply_to_name TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(post_id) REFERENCES forum_posts(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_forum_posts_reply ON forum_posts(is_pinned DESC, last_activity_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_forum_posts_created ON forum_posts(is_pinned DESC, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_forum_replies_post ON forum_replies(post_id, id ASC);
`);

export function hashPassword(pw) {
  return crypto.createHash('sha256').update(`bgclub_salt_${pw}`).digest('hex');
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

// Beijing date helpers (UTC+8)
export function getBeijingNow() {
  const now = new Date();
  return new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60000);
}

export function formatDateYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMondayOfDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diff);
  return formatDateYMD(dt);
}

export function importParsedData({ members, games }, mode = 'merge') {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (mode === 'replace') {
      db.exec('DELETE FROM members');
      db.exec('DELETE FROM games');
    }

    const upsertMember = db.prepare(`
      INSERT INTO members (name, class_name, role, preferred_category, notes)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(class_name, name) DO UPDATE SET
        role = excluded.role,
        preferred_category = CASE WHEN excluded.preferred_category != '' THEN excluded.preferred_category ELSE members.preferred_category END,
        notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE members.notes END
    `);

    for (const m of members) {
      upsertMember.run(m.name, m.class_name, m.role, m.preferred_category, m.notes);
    }

    const upsertGame = db.prepare(`
      INSERT INTO games (seq, name, category, sub_category, min_players, max_players, duration_text, lock_hours, tagline, source_type, holder, status, is_available, stock_count, cover_url, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        seq = COALESCE(excluded.seq, games.seq),
        category = excluded.category,
        sub_category = excluded.sub_category,
        min_players = excluded.min_players,
        max_players = excluded.max_players,
        duration_text = excluded.duration_text,
        lock_hours = excluded.lock_hours,
        tagline = CASE WHEN excluded.tagline != '' THEN excluded.tagline ELSE games.tagline END,
        source_type = excluded.source_type,
        holder = excluded.holder,
        status = excluded.status,
        is_available = excluded.is_available,
        stock_count = excluded.stock_count,
        cover_url = CASE
          WHEN excluded.cover_url LIKE '/covers/gstone_%' OR excluded.cover_url LIKE '/covers/club_%' THEN excluded.cover_url
          WHEN games.cover_url LIKE '/covers/gstone_%' OR games.cover_url LIKE '/covers/net_%' THEN games.cover_url
          ELSE excluded.cover_url
        END,
        notes = excluded.notes
    `);

    for (const g of games) {
      upsertGame.run(
        g.seq,
        g.name,
        g.category,
        g.sub_category,
        g.min_players,
        g.max_players,
        g.duration_text,
        g.lock_hours,
        g.tagline || '',
        g.source_type,
        g.holder,
        g.status,
        g.is_available,
        g.stock_count,
        g.cover_url || getDefaultCoverByCategory(g.category),
        g.notes
      );
    }

    setSetting('last_sync_at', new Date().toISOString());
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function initDatabase() {
  initPokerTables(db);
  ensurePokerDefaults(db);
  initQuizTables(db);
  // Safe schema migrations for existing SQLite databases
  const migrations = [
    "ALTER TABLE games ADD COLUMN tagline TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE games ADD COLUMN contributor_member_id INTEGER",
    "ALTER TABLE tables_room ADD COLUMN tagline TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE tables_room ADD COLUMN start_time TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE tables_room ADD COLUMN end_time TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE tables_room ADD COLUMN start_min INTEGER NOT NULL DEFAULT -1",
    "ALTER TABLE tables_room ADD COLUMN end_min INTEGER NOT NULL DEFAULT -1"
  ];
  for (const sql of migrations) {
    try { db.exec(sql); } catch {}
  }

  // Backfill minute-level start/end times for existing whole-hour tables
  try {
    db.prepare(`
      UPDATE tables_room
      SET start_min = start_hour * 60,
          end_min = end_hour * 60,
          start_time = printf('%02d:00', start_hour),
          end_time = CASE
            WHEN end_hour = 24 THEN '24:00'
            WHEN end_hour > 24 THEN '次日' || printf('%02d:00', end_hour - 24)
            ELSE printf('%02d:00', end_hour)
          END
      WHERE start_min < 0 OR start_time = ''
    `).run();
  } catch {}

  // Clean up any non-动物礼仪师 tables that accidentally inherited 动物礼仪师's default tagline
  try {
    db.prepare(`
      UPDATE tables_room
      SET tagline = ''
      WHERE tagline LIKE '%动物社交潜规则%' AND game_name NOT LIKE '%动物礼仪师%'
    `).run();
  } catch {}

  // Ensure club's 2 standard poker decks exist alongside the 5 Guandan decks
  try {
    db.prepare(`
      INSERT OR IGNORE INTO games (
        seq, name, category, sub_category, min_players, max_players,
        duration_text, lock_hours, tagline, source_type, holder,
        status, is_available, stock_count, cover_url, notes
      ) VALUES (
        56, '普通扑克（2副）', '扑克', '扑克', 2, 10,
        '20-60分钟', 1, '斗地主/德州/升级/干瞪眼百搭标准扑克！随时组局欢乐开打',
        '个人持有', '杜首良', '已入库', 1, 2, '/covers/club_56.jpg',
        '2副标准扑克牌（除5副掼蛋专用牌外）'
      )
    `).run();
  } catch {}

  if (!getSetting('admin_password_hash')) {
    setSetting('admin_password_hash', hashPassword('888888'));
  }
  if (!getSetting('mahjong_club_stock')) {
    setSetting('mahjong_club_stock', '1');
  }
  if (!getSetting('mahjong_lock_hours')) {
    setSetting('mahjong_lock_hours', '2');
  }

  const memberCount = db.prepare('SELECT COUNT(*) AS c FROM members').get().c;
  const gameCount = db.prepare('SELECT COUNT(*) AS c FROM games').get().c;

  if ((memberCount === 0 || gameCount === 0) && fs.existsSync(SEED_XLSX_PATH)) {
    const buf = fs.readFileSync(SEED_XLSX_PATH);
    const parsed = parseExcelBuffer(buf);
    importParsedData(parsed, 'merge');
    console.log(`[DB] Seeded ${parsed.members.length} members and ${parsed.games.length} games from seed.xlsx`);
  }
}

export async function refreshMissingCoversAsync() {
  const rows = db.prepare('SELECT id, name, category, cover_url FROM games').all();
  for (const row of rows) {
    if (!row.cover_url || row.cover_url.startsWith('/covers/cat_')) {
      const better = await ensureGameCover(row.name, row.category);
      if (better && better !== row.cover_url) {
        db.prepare('UPDATE games SET cover_url = ? WHERE id = ?').run(better, row.id);
      }
    }
  }
}
