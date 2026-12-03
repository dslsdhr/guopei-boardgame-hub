import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_PORT = 18091;
const TEST_DB = path.join(ROOT, 'data', 'test_verify_inv.sqlite');

for (const ext of ['', '-wal', '-shm']) {
  if (fs.existsSync(TEST_DB + ext)) fs.unlinkSync(TEST_DB + ext);
}

const serverProc = spawn(
  process.execPath,
  [path.join(ROOT, 'server', 'index.mjs')],
  {
    cwd: ROOT,
    env: { ...process.env, PORT: String(TEST_PORT), DB_PATH: TEST_DB },
    stdio: ['ignore', 'pipe', 'pipe']
  }
);

let serverLogs = '';
serverProc.stdout.on('data', d => { serverLogs += d.toString(); });
serverProc.stderr.on('data', d => { serverLogs += d.toString(); });

async function waitForServer() {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${TEST_PORT}/api/bootstrap`);
      if (r.ok) return r.json();
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('Server failed to start:\n' + serverLogs);
}

try {
  const boot = await waitForServer();
  console.log(`[1] Bootstrap loaded: ${boot.members.length} members, ${boot.games.length} games`);
  if (boot.members.length < 140) throw new Error(`Expected >=140 members, got ${boot.members.length}`);
  if (boot.games.length !== 55) throw new Error(`Expected 55 games, got ${boot.games.length}`);

  const availGames = boot.games.filter(g => g.is_available === 1);
  console.log(`[2] Available games in stock: ${availGames.length}`);
  if (availGames.length !== 17) throw new Error(`Expected 17 available games, got ${availGames.length}`);

  const scout = boot.games.find(g => g.name.includes('马戏星探'));
  const flip7 = boot.games.find(g => g.name.includes('七连翻'));
  const magAth = boot.games.find(g => g.name.includes('魔法运动员'));
  const upup = boot.games.find(g => g.name.includes('UPUP'));
  const epicMelee = boot.games.find(g => g.name.includes('千面之王'));
  const upper2 = boot.games.find(g => g.name.includes('瞎掰王2'));
  const bj = boot.games.find(g => g.name.includes('赌城21点'));

  if (!scout || scout.stock_count !== 2) throw new Error('马戏星探 stock_count !== 2');
  if (!flip7?.tagline?.includes('21点')) throw new Error('七连翻 tagline missing 21点');
  if (!magAth?.tagline?.includes('飞行棋')) throw new Error('胡闹运动会 tagline missing 飞行棋');
  if (!upup || !epicMelee || !upper2 || !bj) throw new Error('Missing one of the 5 personal games');
  console.log('[3] Verified 5 added games + SCOUT 2盒 + taglines:', {
    scout: `${scout.name} (stock=${scout.stock_count}, cover=${scout.cover_url})`,
    flip7: `${flip7.name} -> ${flip7.tagline}`,
    magAth: `${magAth.name} -> ${magAth.tagline}`
  });

  // Verify Gstone live lookup endpoint
  const gsRes = await fetch(`http://127.0.0.1:${TEST_PORT}/api/gstone/lookup?q=${encodeURIComponent('璀璨宝石')}`).then(r => r.json());
  const gsTop = gsRes.items?.[0];
  console.log('[4] /api/gstone/lookup?q=璀璨宝石 =>', {
    count: gsRes.items?.length,
    gstoneId: gsTop?.gstoneId,
    name: gsTop?.name,
    players: `${gsTop?.minPlayers}-${gsTop?.maxPlayers}`,
    durationText: gsTop?.durationText,
    remoteCover: gsTop?.remoteCover?.slice(0, 60)
  });
  if (!gsTop || gsTop.minPlayers !== 2 || gsTop.maxPlayers !== 4) {
    throw new Error('Gstone lookup for 璀璨宝石 failed');
  }

  // Verify member contribution endpoint (upgrade wishlist item + add brand new game)
  const pres = boot.members.find(m => m.name === '杜首良') || boot.members[0];
  const contribRes = await fetch(`http://127.0.0.1:${TEST_PORT}/api/games/contribute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      memberId: pres.id,
      name: '画物语（Dixit）',
      category: '德美毛',
      sub_category: '毛线',
      min_players: 3,
      max_players: 8,
      duration_text: '30分钟',
      lock_hours: 1,
      stock_count: 1,
      tagline: '脑洞看图猜词鼻祖！说太直白和太晦涩都没分',
      notes: '基础版'
    })
  }).then(r => r.json());
  console.log('[5] Member contributed game:', contribRes);
  if (!contribRes.ok) throw new Error('Contribute failed: ' + JSON.stringify(contribRes));

  // Verify creating a table inherits game tagline
  const createTableRes = await fetch(`http://127.0.0.1:${TEST_PORT}/api/tables`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creatorMemberId: pres.id,
      playDate: '2026-12-05',
      startHour: 19,
      category: flip7.category,
      gameSource: '社内提供',
      gameId: flip7.id,
      maxPlayers: 6,
      creatorMode: 'player_and_special'
    })
  }).then(r => r.json());
  if (!createTableRes.ok) throw new Error('Create table failed: ' + JSON.stringify(createTableRes));

  const boot2 = await fetch(`http://127.0.0.1:${TEST_PORT}/api/bootstrap?week=2026-11-30`).then(r => r.json());
  const createdTable = boot2.tables.find(t => t.id === createTableRes.tableId);
  console.log('[6] Created table tagline:', createdTable?.tagline);
  if (!createdTable?.tagline?.includes('21点')) {
    throw new Error('Table did not inherit game tagline!');
  }

  console.log('\n✅ ALL LOCAL E2E CHECKS PASSED!');
} finally {
  serverProc.kill();
  await new Promise(r => setTimeout(r, 400));
  for (const ext of ['', '-wal', '-shm']) {
    try { if (fs.existsSync(TEST_DB + ext)) fs.unlinkSync(TEST_DB + ext); } catch {}
  }
}
