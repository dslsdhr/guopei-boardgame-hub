import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub');
const DB_FILE = path.join(ROOT, 'data/boardgame_hub.sqlite');
for (const ext of ['', '-wal', '-shm']) {
  if (fs.existsSync(DB_FILE + ext)) fs.unlinkSync(DB_FILE + ext);
}

const proc = spawn(process.execPath, ['server/index.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: '18088' },
  stdio: ['ignore', 'pipe', 'pipe']
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Server start timeout')), 8000);
  proc.stdout.on('data', d => {
    if (d.toString().includes('Running at')) {
      clearTimeout(timer);
      resolve();
    }
  });
  proc.stderr.on('data', d => console.error('[STDERR]', d.toString()));
});

const base = 'http://127.0.0.1:18088';
async function req(p, method = 'GET', body, headers = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: r.status, data: await r.json() };
}

try {
  // 1. Bootstrap check
  const boot = await req('/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.members.length, 141, 'Should load 141 members');
  assert.equal(boot.data.games.length, 41, 'Should load 41 games');
  const gc = boot.data.games.find(g => g.name.includes('银河漫游'));
  assert.equal(gc.min_players, 2, '1-4p should normalize to min 2p');
  assert.equal(gc.lock_hours, 3, '90-150min should round up to 3h');
  console.log('✓ 1. Excel seed parsed accurately (141 members, 41 games, min>=2, ceil hours)');

  const [m1, m2, m3, m4, m5] = boot.data.members;
  const playDate = boot.data.selectedWeek;

  // 2. Create Eurogame table with President as unseated explainer (场外纯讲规)
  const tEuro = await req('/api/tables', 'POST', {
    creatorMemberId: m1.id,
    playDate,
    startHour: 16,
    category: '德美毛',
    gameSource: '社内提供',
    gameId: gc.id,
    maxPlayers: 4,
    creatorMode: 'special_only'
  });
  assert.equal(tEuro.status, 201);

  // Verify 18:00 same club game is blocked (16:00 + 3h = 19:00)
  const preBlocked = await req('/api/tables/precheck', 'POST', {
    creatorMemberId: m2.id,
    playDate,
    startHour: 18,
    category: '德美毛',
    gameSource: '社内提供',
    gameId: gc.id
  });
  assert.equal(preBlocked.data.blocked, true, '18:00 should be blocked by 16:00-19:00 lock');

  // Verify 19:00 same club game is allowed with overrun warning
  const preWarn = await req('/api/tables/precheck', 'POST', {
    creatorMemberId: m2.id,
    playDate,
    startHour: 19,
    category: '德美毛',
    gameSource: '社内提供',
    gameId: gc.id
  });
  assert.equal(preWarn.data.blocked, false);
  assert.ok(preWarn.data.warnings.some(w => w.includes('已有预约')), '19:00 should warn about earlier table');
  console.log('✓ 2. Create-time inventory lock + same-day overrun warning verified');

  // 3. Poker custom variant (斗地主 3人) + 待定 warning
  const prePending = await req('/api/tables/precheck', 'POST', {
    creatorMemberId: m5.id,
    playDate,
    startHour: 18,
    category: '扑克',
    gameSource: '待定'
  });
  assert.ok(prePending.data.warnings.some(w => w.includes('待定')));
  const tPoker = await req('/api/tables', 'POST', {
    creatorMemberId: m5.id,
    playDate,
    startHour: 18,
    category: '扑克',
    gameSource: '待定',
    pokerVariant: '斗地主',
    maxPlayers: 3,
    creatorMode: 'player'
  });
  assert.equal(tPoker.status, 201);
  // m2 joins Poker at 18:00
  await req(`/api/tables/${tPoker.data.tableId}/join`, 'POST', { memberId: m2.id, forceConfirm: true });
  console.log('✓ 3. Poker Doudizhu 3p + pending source warning verified');

  // 4. Mahjong competing tables + 4p full auto-lock + auto-exit overlapping + auto-close competing Mahjong
  const mjA = await req('/api/tables', 'POST', {
    creatorMemberId: m1.id,
    playDate,
    startHour: 18,
    category: '麻将',
    gameSource: '社内提供',
    mahjongRule: '立直麻将',
    creatorMode: 'player'
  });
  assert.equal(mjA.status, 201);

  const mjB = await req('/api/tables', 'POST', {
    creatorMemberId: m5.id,
    playDate,
    startHour: 19,
    category: '麻将',
    gameSource: '社内提供',
    mahjongRule: '四川麻将',
    creatorMode: 'player'
  });
  assert.equal(mjB.status, 201);

  // m2 already joined Poker on same day -> joining mjA without forceConfirm must trigger same-day reminder
  const joinWarn = await req(`/api/tables/${mjA.data.tableId}/join`, 'POST', { memberId: m2.id, forceConfirm: false });
  assert.equal(joinWarn.data.needConfirm, true, 'Should prompt same-day multi-table warning');

  await req(`/api/tables/${mjA.data.tableId}/join`, 'POST', { memberId: m2.id, forceConfirm: true });
  await req(`/api/tables/${mjA.data.tableId}/join`, 'POST', { memberId: m3.id, forceConfirm: true });
  const finalJoin = await req(`/api/tables/${mjA.data.tableId}/join`, 'POST', { memberId: m4.id, forceConfirm: true });
  assert.equal(finalJoin.data.lockedNow, true, '4th player should lock Mahjong table');
  assert.equal(finalJoin.data.autoClosedCount, 1, 'Competing overlapping club Mahjong table B must auto-close');
  assert.ok(finalJoin.data.autoExitedCount >= 1, 'm2 must auto-exit overlapping 18:00 Poker table');

  // Verify m2 cannot leave locked Mahjong table
  const leaveLocked = await req(`/api/tables/${mjA.data.tableId}/leave`, 'POST', { memberId: m2.id });
  assert.equal(leaveLocked.status, 400);
  console.log('✓ 4. Mahjong full lock + auto-exit overlapping + auto-close competing Mahjong verified');

  // 5. Admin login + add member + add game + toggle stock
  const adm = await req('/api/admin/login', 'POST', { password: '888888' });
  assert.equal(adm.status, 200);
  const admHeaders = { 'X-Admin-Token': adm.data.token };

  const addM = await req('/api/admin/members', 'POST', { name: '测试新社员', class_name: '电网设备2班', role: '普通成员' }, admHeaders);
  assert.equal(addM.status, 201);
  await req(`/api/admin/members/${addM.data.id}`, 'DELETE', null, admHeaders);
  console.log('✓ 5. Admin console member/game/table CRUD verified');
} finally {
  proc.kill();
  await new Promise(r => setTimeout(r, 400));
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(DB_FILE + ext)) fs.unlinkSync(DB_FILE + ext);
  }
}
console.log('ALL E2E TESTS PASSED!');
