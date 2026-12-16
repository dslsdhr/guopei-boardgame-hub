import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { computePots, splitPot, inferWinners } from '../pots.mjs';
import { assertChipConservation } from '../engine.mjs';
import { initPokerTables, readRoom, submitAction, history } from '../store.mjs';
import { ensurePokerDefaults } from '../auth.mjs';
import { handlePokerRequest } from '../routes.mjs';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
  initPokerTables(db);
  const read = () => readRoom(db);
  const send = (type, payload = {}) => submitAction(db, {
    type, payload, expectedVersion: read().version, requestId: randomUUID()
  }, '小林');
  const add = (name, immediate = false) => {
    send('add', { name, immediate });
    return read().state.players.at(-1).playerId;
  };
  return { db, read, send, add };
}

const bets = (...values) => values.map((n, i) => ({
  playerId: 'ABCDE'[i], handBet: Math.abs(n), folded: n < 0, inHand: true
}));

test('分层前退还唯一最高注，弃牌只贡献金额，推断下一池', () => {
  const { pots, uncalledRefund } = computePots(bets(180, 350, 500, -75));
  assert.deepEqual(uncalledRefund, { playerId: 'C', amount: 150 });
  assert.deepEqual(pots, [
    { amount: 615, eligible: ['A','B','C'] },
    { amount: 340, eligible: ['B','C'] }
  ]);
  assert.deepEqual(inferWinners(['A','B'], pots[1]), ['B']);
  assert.deepEqual(inferWinners(['A'], pots[1]), []);
});

test('弃牌不制造边池，奇数按庄家左侧顺时针分配', () => {
  const { pots } = computePots(bets(8,8,8,-5,-5));
  assert.deepEqual(pots, [{ amount: 34, eligible: ['A','B','C'] }]);
  assert.deepEqual(splitPot(pots[0], ['A','B'], [...'ABCDE'], 'B'), { A:17, B:17 });
  assert.deepEqual(splitPot({ ...pots[0], amount:35 }, ['A','C','B'], [...'ABCDE'], 'A'), { A:11, B:12, C:12 });
  assert.throws(() => splitPot(pots[0], ['D'], [...'ABCDE'], 'A'));
  assert.throws(() => splitPot(pots[0], ['A','A'], [...'ABCDE'], 'A'));
  assert.equal(computePots(bets(4,4,-15)).pots[0].amount, 23);
});

test('自由点选、盲注、跟至指定全下、跨街、随时补码与守恒', t => {
  const { read, add, send } = setup(t);
  const [a,b,c,d] = [...'ABCD'].map(n => add(n));
  send('rebuy', { playerId:c, amount:500 });
  send('start');
  assert.deepEqual(read().state.players.map(p => p.streetBet), [0,5,10,0]);
  send('bet', { playerId:d, target:45 });
  send('call', { playerId:a });
  send('bet', { playerId:b, target:25 });
  send('allIn', { playerId:b });
  send('bet', { playerId:c, target:600 });
  send('matchAllIn', { playerId:a, otherId:b });
  send('call', { playerId:d });
  assert.deepEqual(read().state.players.map(p => p.handBet), [500,500,600,500]);
  send('rebuy', { playerId:b, amount:88 });
  assert.throws(() => send('bet', { playerId:b, target:501 }));
  send('next');
  assert.deepEqual(read().state.players.map(p => p.streetBet), [0,0,0,0]);
  assert.deepEqual(read().state.players.map(p => p.handBet), [500,500,600,500]);
  send('check', { playerId:c });
  assert.equal(read().conservationCheck.total, 2588);
  const broken = read().state;
  broken.players[0].stack++;
  assert.throws(() => assertChipConservation(broken));
  send('settle', { winners:[[a,b]] });
  assert.deepEqual(read().state.players.map(p => p.stack), [1000,1088,500,0]);
});

test('候场、立即加入、暂离、庄家轮转、离场、归档及撤销', t => {
  const { db, read, add, send } = setup(t);
  const a = add('A'), b = add('B');
  send('start');
  const c = add('C'), d = add('D', true);
  assert.equal(read().state.players[2].initial, 0);
  send('fold', { playerId:d });
  send('fold', { playerId:b });
  send('settle');
  send('away', { playerId:a });
  send('leave', { playerId:d });
  send('start');
  assert.equal(read().state.dealerId, b);
  assert.equal(read().state.players[2].playerId, c);
  assert.deepEqual(read().state.players.map(p => p.streetBet), [0,5,10,0]);
  send('resume', { playerId:a });
  send('archive');
  assert.equal(read().state.players.length, 0);
  assert.equal(history(db).sessions[0].players.reduce((sum,p) => sum + p.net,0), 0);
  send('undo');
  assert.equal(history(db).sessions.length, 0);
  assert.equal(read().conservationCheck.total, 2000);
});

test('撤销结算、全下、下注，快照复原且版本单调递增', t => {
  const { read, add, send } = setup(t);
  const a = add('A'), b = add('B');
  send('start');
  const snapshots = [read().state];
  send('bet', {playerId:a,target:120});
  snapshots.push(read().state);
  send('allIn', {playerId:b});
  snapshots.push(read().state);
  send('settle', { winners:[[a]] });
  for (const snapshot of snapshots.reverse()) {
    const v = read().version;
    send('undo');
    assert.deepEqual(read().state, snapshot);
    assert.equal(read().version, v + 1);
  }
});

test('请求重放、过期版本、非法输入都不会重复扣筹码', t => {
  const { db, read, add, send } = setup(t);
  const a = add('A');
  add('B');
  send('start');
  const action = { requestId:randomUUID(), expectedVersion:read().version, type:'bet', payload:{ playerId:a, target:50 } };
  submitAction(db, action, '小林');
  const after = read();
  submitAction(db, action, '小林');
  assert.deepEqual(read(), after);
  assert.throws(() => submitAction(db, {...action,requestId:randomUUID()}, '其他'), { status:409 });
  for (const target of [null, 0, 60.5, 501, '99']) assert.throws(() => send('bet',{ playerId:a, target }));
  assert.deepEqual(read(), after);
});

test('逐池校验赢家，失败整体回滚，摊牌结算可撤销', t => {
  const { read, add, send } = setup(t);
  const ids = [];
  for (const [name,initial] of [['甲',180],['乙',350],['丙',500],['丁',500]]) {
    send('config',{initial,autoBlind:false});
    ids.push(add(name));
  }
  const [a,b,c,d] = ids;
  send('start');
  assert.equal(read().state.players.reduce((sum,p) => sum+p.handBet,0),0);
  for (const playerId of [c,b,a]) send('allIn',{playerId});
  send('bet',{playerId:d,target:75});
  send('fold',{playerId:d});
  for (const street of ['翻牌','转牌','河牌','摊牌结算']) {
    send('next');
    assert.equal(read().state.street,street);
  }
  const snapshot = read();
  assert.throws(() => send('settle',{winners:[[b],[a]]}));
  assert.deepEqual(read(),snapshot);
  send('settle',{winners:[[a,b],[b]]});
  assert.deepEqual(read().state.players.map(p=>p.stack),[307,648,150,425]);
  send('undo');
  assert.deepEqual(read().state,snapshot.state);
  assert.equal(read().version,snapshot.version+2);
});

test('自定义盲注、关闭补码、短筹码扣盲和本手后离场', t => {
  const { read, add, send } = setup(t);
  send('config',{initial:3,smallBlind:2,bigBlind:5,allowRebuy:false});
  const a = add('甲'), b = add('乙');
  assert.throws(() => send('rebuy',{playerId:b}));
  send('start');
  assert.deepEqual(read().state.players.map(p=>p.streetBet),[2,3]);
  assert.equal(read().state.players[1].allIn,true);
  send('leave',{playerId:b});
  send('call',{playerId:a});
  send('settle',{winners:[[b]]});
  assert.equal(read().state.players[1].finalChips,6);
  assert.equal(read().state.players[1].status,'left');
  assert.equal(read().conservationCheck.accounted,6);
});

test('真实 HTTP 登录、独立 SSE、并发 409、撤销会话、限速', async t => {
  const { db } = setup(t);
  await ensurePokerDefaults(db);
  const server = createServer((req,res) => handlePokerRequest(req,res,db,r => r.headers['x-admin-token'] === 'test'));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/';
  let cookie = '';
  const api = (path, data, headers={}) => fetch(url + path, {
    method: data ? 'POST' : 'GET', body:JSON.stringify(data),
    headers:{ cookie, 'content-type':'application/json', ...headers }
  });
  assert.deepEqual(await (await api('poker/status')).json(), { enabled:true, authenticated:false, sessionDisplayName:'' });
  for (const path of ['poker/state','poker/history','poker/events','admin/poker/config']) assert.equal((await api(path)).status,401);
  const login = {password:'poker500', displayName:'手机甲'};
  const res = await api('poker/login', login);
  const raw = res.headers.get('set-cookie');
  assert.match(raw,/HttpOnly; SameSite=Lax/);
  assert.doesNotMatch(raw,/Secure/);
  cookie = raw.split(';')[0];
  const stream = (await api('poker/events')).body.getReader();
  const event = async () => JSON.parse(new TextDecoder().decode((await stream.read()).value).split('data: ')[1]);
  assert.deepEqual(await event(), {version:0});
  const action = {type:'add', payload:{name:'甲'}, expectedVersion:0, requestId:randomUUID()};
  const results = await Promise.all([action, {...action,requestId:randomUUID(), payload:{name:'乙'}}].map(x => api('poker/action', x)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.deepEqual(await event(), {version:1});
  assert.equal((await api('poker/login',login,{cookie:'','x-forwarded-proto':'https'})).headers.get('set-cookie').includes('Secure'),true);
  const admin = {'x-admin-token':'test'};
  assert.equal((await api('admin/poker/config',{newPassword:'updated'},admin)).status,200);
  assert.equal((await stream.read()).done,true);
  assert.equal((await api('poker/state')).status,401);
  assert.equal((await api('poker/login',{...login,password:'updated'})).status,200);
  for(let i=0;i<5;i++) assert.equal((await api('poker/login',login)).status,401);
  assert.equal((await api('poker/login',login)).status,429);
});
