import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { initPokerTables, createPokerRoom, listRooms, readRoom, submitAction } from '../store.mjs';
import { ensurePokerDefaults } from '../auth.mjs';
import { handlePokerRequest } from '../routes.mjs';

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  initPokerTables(db);
  return db;
}

function table(t, stacks = [500, 500], config = {}) {
  const db = database(t);
  const { roomId } = createPokerRoom(db, { mode:'online', initial:stacks[0], ...config }, 'A');
  const read = (name = 'A') => readRoom(db, roomId, name);
  const state = () => read().state;
  const raw = () => JSON.parse(db.prepare('SELECT state_json FROM poker_rooms WHERE room_id=?').get(roomId).state_json);
  const act = (actor, type, payload = {}) => {
    submitAction(db, roomId, { requestId:randomUUID(), expectedVersion:read().version, type, payload }, actor);
    assert.equal(read().conservationCheck.ok, true);
    return state();
  };
  for (let i = 1; i < stacks.length; i++) {
    if (stacks[i] !== state().config.initial) act('A', 'config', { initial:stacks[i] });
    const name = 'ABCD'[i];
    act(name, 'add', { name });
  }
  const turn = () => state().players.find(p => p.playerId === state().currentActorId);
  const play = (type, target) => act(turn().name, type, { playerId:turn().playerId, target });
  return { db, roomId, read, state, raw, act, turn, play };
}

test('旧房间幂等迁移并保持线下模式，线上房独立', t => {
  const db = database(t);
  const old = createPokerRoom(db, {}, 'A');
  db.exec('ALTER TABLE poker_rooms DROP COLUMN mode');
  initPokerTables(db);
  initPokerTables(db);
  assert.equal(readRoom(db, old.roomId).mode, 'chips');
  const r = createPokerRoom(db, { mode:'online' }, 'A');
  assert.equal(readRoom(db, r.roomId).mode, 'online');
  assert.equal(listRooms(db).rooms.length, 2);
});

test('十类牌型、轮子、踢脚、同分和最佳五张', async () => {
  const { evaluateSevenCards } = await import('../evaluator.mjs');
  const ev = s => evaluateSevenCards(s.split(' '));
  const hands = [
    ['Ks Qs 8s 6d 4h 3c 2h', '高牌（K最大）'], ['As Ad Jh 9c 7h', '一对（A）'],
    ['Qs Qd 8h 8d As', '两对（Q和8）'], ['9s 9h 9c 3d Ah', '三条（9）'],
    ['As 2d 3c 4h 5d', '顺子（5最大）'], ['As Ts 9s 8s 2s', '同花（A最大）'],
    ['Ks Kh Kd 9d 9c 9h Ah', '葫芦（K带9）'], ['Js Jc Jh Jd 3d', '四条（J）'],
    ['As 2s 3s 4s 5s', '同花顺（5最大）'], ['As Ks Qs Js Ts 2d 3c', '皇家同花顺']
  ];
  let prev = -1;
  hands.forEach(([cards,label],category) => {
    const hand = ev(cards);
    assert.equal(hand.category, category);
    assert.equal(hand.label, label);
    assert.ok(Number.isSafeInteger(hand.score) && hand.score > prev);
    assert.equal(new Set(hand.bestFive).size, 5);
    assert.equal(evaluateSevenCards(hand.bestFive).score, hand.score);
    prev = hand.score;
  });
  assert.ok(ev('2s 3s 4s 5s 6s').score > ev('As 2s 3s 4s 5s').score);
  assert.ok(ev('Js Jc Jh Jd 4d').score > ev('Js Jc Jh Jd 3d').score);
  assert.ok(ev('As Ad Kd Qs 9h').score > ev('As Ad Kd Qs 8h').score);
  assert.equal(ev('As Ks Qh Jh Td 3h 2c').score, ev('Ad Kd Qs Js Tc 8h 7c').score);
});

test('四人正常打完四街，轮转庄盲，候场下一手入座', t => {
  const { state, act, raw, play, turn, read } = table(t, [500,500,500,500]);
  act('A','start');
  assert.equal(turn().name, 'D');
  assert.equal(new Set([...raw().deck,...raw().players.flatMap(p => p.holeCards)]).size, 52);
  act('E','add',{ name:'E', immediate:true });
  assert.equal(state().players.at(-1).status, 'waiting');
  for (const type of ['call','call','call','check']) play(type);
  for (const [street,count] of [['翻牌',3],['转牌',4],['河牌',5]]) {
    assert.equal(state().street, street);
    assert.equal(state().communityCards.length, count);
    assert.equal(turn().name, 'B');
    for (let i=0; i<4; i++) play('check');
  }
  assert.equal(state().street, null);
  assert.equal(state().lastResult.showdown.length, 4);
  assert.equal(state().lastResult.pots[0].amount, 40);
  assert.equal(read().conservationCheck.total, 2000);
  act('A','start');
  assert.equal(state().dealerId, state().players[1].playerId);
  assert.equal(state().players[4].holeCards.length, 2);
  assert.equal(read().conservationCheck.total, 2500);
});

test('短全下不能重开加注，完整加注重开；三人全下分池、退款、奇数顺时针分', t => {
  const { state, db, roomId, act, raw, play, read } = table(t, [101,350,200]);
  act('A','start');
  const snapshot = raw();
  // 固定公共牌为皇家同花顺，所有池平分。
  const board = ['As','Ks','Qs','Js','Ts'];
  const rest = [...snapshot.deck, ...snapshot.players.flatMap(p => p.holeCards)].filter(c => !board.includes(c));
  for (const p of snapshot.players) p.holeCards = rest.splice(0,2);
  snapshot.deck = [...rest, ...board];
  db.prepare('UPDATE poker_rooms SET state_json=? WHERE room_id=?').run(JSON.stringify(snapshot), roomId);
  play('allIn');
  assert.equal(state().minRaiseDelta, 91);
  play('allIn');
  assert.equal(state().minRaiseDelta, 249);
  play('allIn');
  const [a,b,c] = state().players;
  const result = state().lastResult;
  assert.equal(state().street, null);
  assert.equal(state().communityCards.length, 5);
  assert.deepEqual(result.pots.map(p => p.amount), [303,198]);
  assert.deepEqual(result.uncalledRefund, { playerId:b.playerId, amount:150 });
  assert.deepEqual([a.stack,b.stack,c.stack], [101,350,200]);
  assert.equal(read().conservationCheck.total, 651);
  const odd = table(t);
  odd.act('C','add');
  odd.act('A','start');
  const round = odd.raw();
  round.deck = snapshot.deck;
  round.players.forEach((p,i) => { p.holeCards = snapshot.players[i].holeCards; });
  odd.db.prepare('UPDATE poker_rooms SET state_json=? WHERE room_id=?').run(JSON.stringify(round), odd.roomId);
  odd.play('allIn');
  odd.play('fold');
  odd.play('call');
  assert.deepEqual(odd.state().players.map(p => p.stack),[502,495,503]);
  assert.deepEqual(odd.state().players[1].holeCards,[]);
  assert.equal(odd.state().lastResult.showdown.length,2);

  const short = table(t,[500,35,500]);
  short.act('A','start');
  short.play('bet',30);
  short.play('allIn');
  assert.equal(short.state().minRaiseDelta,20);
  short.play('call');
  assert.throws(() => short.play('bet',55));
  assert.throws(() => short.play('allIn'));
  short.play('call');
  assert.equal(short.state().street,'翻牌');
  short.play('bet',20);
  short.play('bet',40);
  short.play('bet',60);
  short.play('call');
  assert.equal(short.state().street,'转牌');
});

test('单挑顺序、无真人时限、房主应急、弃牌不公开、赢家自愿亮牌', async t => {
  const { state, read, act, play, turn } = table(t);
  act('A','start');
  assert.equal(state().dealerId, state().sbId);
  assert.equal(turn().name,'A');
  play('call');
  const v = read().version;
  await delay(1150);
  assert.equal(read().version,v);
  const playerId = turn().playerId;
  assert.throws(() => act('B','forcePass',{playerId}), { status:403 });
  act('A','forcePass',{playerId});
  assert.equal(state().street,'翻牌');
  assert.equal(turn().name,'B');
  play('check');
  play('bet',25);
  act('A','forcePass',{playerId});
  assert.equal(state().street,null);
  assert.deepEqual(read('B').state.players[0].holeCards,[]);
  assert.deepEqual(state().players[1].holeCards,[]);
  assert.throws(() => act('B','reveal',{playerId:state().players[0].playerId}), { status:403 });
  act('A','reveal',{playerId:state().players[0].playerId});
  assert.deepEqual(read('B').state.players[0].holeCards,state().players[0].holeCards);
});


async function http(t) {
  const db = database(t);
  ensurePokerDefaults(db);
  const server = createServer((req,res) => handlePokerRequest(req,res,db,() => true));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const api = async (path,data,cookie='',headers={}) => fetch('http://127.0.0.1:' + server.address().port + '/api/' + path,{
    method:data ? 'POST' : 'GET', body:data ? JSON.stringify(data) : undefined,
    headers:{ cookie, 'content-type':'application/json', ...headers }
  });
  const login = async displayName => {
    const res = await api('poker/login',{ password:'poker500', displayName });
    assert.equal(res.status,200);
    return res.headers.get('set-cookie').split(';')[0];
  };
  const a = await login('A');
  const created = await api('poker/rooms',{ mode:'online' },a);
  const { roomId, room } = await created.json();
  const path = 'poker/rooms/' + roomId + '/';
  const read = async (cookie=a) => (await api(path+'state',null,cookie)).json();
  const action = async (cookie,type,payload={},status=200,actorName) => {
    const expectedVersion = db.prepare('SELECT version FROM poker_rooms WHERE room_id=?').get(roomId).version;
    const res = await api(path+'action',{ requestId:randomUUID(),expectedVersion,type,payload,actorName },cookie);
    const data = await res.json();
    assert.equal(res.status,status, data.error || type);
    assert.ok(!data.state || !('deck' in data.state));
    return data;
  };
  return { db, a, api, login, room, roomId, path, read, action };
}

test('真实 HTTP 隔离手牌，拒绝伪造姓名、换号、代打和客户端驱动 AI', async t => {
  const { a, api, login, room, roomId, path, read, action } = await http(t);
  assert.equal(room.mode,'online');
  const b = await login('B');
  await action(b,'add',{name:'B'});
  await action(a,'addBot',{style:'balanced'});
  const start = await action(a,'start');
  const [pa,pb,bot] = start.state.players;
  assert.deepEqual(pb.holeCards,['??','??']);
  assert.deepEqual(bot.holeCards,['??','??']);
  assert.match(pa.holeCards[0],/^[2-9TJQKA][shdc]$/);
  const view = await read();
  assert.match(view.state.myHandHint,/高牌|一对/);
  assert.deepEqual(view.state.players[0].holeCards,pa.holeCards);
  assert.deepEqual((await read(b)).state.players[0].holeCards,['??','??']);
  assert.ok(!JSON.stringify(view).includes('"deck"'));
  await action(a,'bet',{playerId:pb.playerId,target:50},403);
  await action(a,'bet',{playerId:pb.playerId,target:50},403,'B');
  await action(a,'fold',{playerId:bot.playerId,botTurn:true},403);
  assert.equal((await api(path+'state',null,a,{'x-poker-actor':'B'})).status,401);
  const impersonator = await login('B');
  assert.equal((await api(path+'state',null,impersonator)).status,403);
  await action(impersonator,'fold',{playerId:pb.playerId},403);
  await action(b,'closeRoom',{},403);
  await action(a,'removeBot',{playerId:bot.playerId});
  await action(a,'allIn',{playerId:pa.playerId});
  await action(b,'allIn',{playerId:pb.playerId});
  await action(a,'forcePass',{playerId:bot.playerId},403);
  let result;
  for (let i=0;i<35;i++) {
    result = await read();
    if (!result.state.street) break;
    await delay(80);
  }
  assert.equal(result.state.street,null);
  assert.equal(result.state.players[2].status,'left');
  for (const p of result.state.players.slice(0,2)) {
    assert.ok(p.revealed && p.holeCards.length === 2 && p.holeCards[0] !== '??');
  }
  assert.ok(result.state.lastResult.showdown.every(p => p.bestFive.length === 5));
  const history = await (await api(path+'history',null,a)).json();
  assert.doesNotMatch(JSON.stringify(history),/deck|holeCards|before_json/);
  const lobby = await (await api('poker/rooms',null,a)).json();
  assert.equal(lobby.rooms.find(r => r.roomId === roomId).humanCount,2);
});

test('1 真人 + 2 AI 连打三手，SSE 唤醒、连续调度、无死锁和筹码守恒', { timeout:60000 }, async t => {
  const { db, a, api, roomId, read, action } = await http(t);
  await action(a,'addBot',{style:'caller'});
  let room = await action(a,'addBot',{style:'loose'});
  const playerId = room.state.players[0].playerId;
  for (let i=1;i<=3;i++) {
    if (!room.state.players[0].stack) room = await action(a,'rebuy',{playerId,amount:500});
    room = await action(a,'start');
    const total = room.conservationCheck.total;
    // 首手直接写库模拟重启前停在 AI 回合，仅 SSE 订阅触发续跑。
    if (i === 1) {
      submitAction(db,roomId,{requestId:randomUUID(),expectedVersion:room.version,type:'call',payload:{playerId}},'A');
      const stream = (await api('poker/events?roomId='+roomId,null,a)).body.getReader();
      const first = await stream.read();
      assert.match(new TextDecoder().decode(first.value),/version/);
      const next = await stream.read();
      assert.match(new TextDecoder().decode(next.value),new RegExp('"version":'+(room.version+2)));
      await stream.cancel();
      room = await read();
    }
    for (let n=0;room.state.street && n<150;n++) {
      assert.equal(room.conservationCheck.accounted,total);
      if (room.state.currentActorId === playerId) {
        room = await action(a,room.state.myOptions.need ? 'call' : 'check',{playerId});
      } else {
        await delay(125);
        room = await read();
      }
    }
    assert.equal(room.state.street,null);
    assert.equal(room.state.hand,i);
    assert.equal(room.conservationCheck.total,total);
    assert.equal(room.conservationCheck.accounted,total);
    assert.ok(room.state.lastResult.pots.length);
  }
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM poker_actions WHERE actor LIKE 'AI·%'").get().n >= 6);
});
