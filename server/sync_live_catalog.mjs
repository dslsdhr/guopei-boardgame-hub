import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase, importParsedData } from './db.mjs';
import { parseExcelBuffer } from './excelSync.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = path.resolve(__dirname, '..', 'data', 'seed.xlsx');

initDatabase();

// Normalize known typo class name in-place so existing member IDs stay untouched
db.prepare(`
  UPDATE members
  SET class_name = '电网运行3班'
  WHERE name = '闵海' AND class_name = '电网运行技术3班'
`).run();
db.prepare(`
  UPDATE members
  SET class_name = '数字化建运1班'
  WHERE class_name = '数字化建运一班'
`).run();

// Preserve any user-contributed games while refreshing seed catalog cleanly
db.prepare('DELETE FROM games WHERE contributor_member_id IS NULL').run();

const parsed = parseExcelBuffer(fs.readFileSync(SEED_PATH));
importParsedData(parsed, 'merge');

// Re-link any open tables whose game_name matches a newly synced game
const allGames = db.prepare('SELECT id, name, tagline, cover_url FROM games').all();
for (const g of allGames) {
  db.prepare(`
    UPDATE tables_room
    SET game_id = ?, tagline = CASE WHEN tagline = '' THEN ? ELSE tagline END
    WHERE game_name = ?
  `).run(g.id, g.tagline || '', g.name);
}

const mCount = db.prepare('SELECT COUNT(*) AS c FROM members').get().c;
const gCount = db.prepare('SELECT COUNT(*) AS c FROM games').get().c;
const availCount = db.prepare('SELECT COUNT(*) AS c FROM games WHERE is_available = 1').get().c;
const tCount = db.prepare('SELECT COUNT(*) AS c FROM tables_room').get().c;
const fCount = db.prepare('SELECT COUNT(*) AS c FROM forum_posts').get().c;

console.log(JSON.stringify({
  ok: true,
  members: mCount,
  games: gCount,
  availableGames: availCount,
  tablesPreserved: tCount,
  forumPostsPreserved: fCount
}));
