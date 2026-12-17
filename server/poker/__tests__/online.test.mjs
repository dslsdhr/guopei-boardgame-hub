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

test('快速比牌器与完整比牌器 500 组随机 7 张牌得分完全一致', async () => {
  const { evaluateSevenCards, fastScoreSeven, cardToInt, ranks } = await import('../evaluator.mjs');
  const deck = [...ranks].flatMap(r => [...'shdc'].map(s => r + s));
  for (let i = 0; i < 500; i++) {
    const copy = [...deck];
    const hand = [];
    for (let k = 0; k < 7; k++) {
      const idx = Math.floor(Math.random() * copy.length);
      hand.push(copy.splice(idx, 1)[0]);
    }
    const slow = evaluateSevenCards(hand).score;
    const fast = fastScoreSeven(hand.map(cardToInt));
    assert.equal(fast, slow, `mismatch for ${hand.join(' ')}`);
  }
});

test('线上模式仅出局清零后可复活补充 500，复活累计二世/三世且 AI 复活同样递增', async t => {
  const { generationLabel } = await import('../onlineEngine.mjs');
  assert.equal(generationLabel(0), '');
  assert.equal(generationLabel(1), '二世');
  assert.equal(generationLabel(2), '三世');
  assert.equal(generationLabel(9), '十世');
  assert.equal(generationLabel(10), '十一世');
  assert.equal(generationLabel(19), '二十世');

  const { state, db, roomId, act, raw, play } = table(t, [500, 500]);
  const aId = state().players[0].playerId;
  // 存活时禁止补码
  assert.throws(() => act('A', 'rebuy', { playerId: aId, amount: 500 }), { status: 400 });
  // 构造一局 A 全下输给 B，让 A 出局清零
  act('A', 'start');
  const snap = raw();
  snap.players[0].holeCards = ['2c', '7d'];
  snap.players[1].holeCards = ['As', 'Ah'];
  snap.deck = ['3h', '4s', '9c', 'Jd', 'Kh', ...snap.deck.filter(c => !['2c','7d','As','Ah','3h','4s','9c','Jd','Kh'].includes(c))];
  // pop() pulls from end of deck, so put our controlled 5 board cards at the end
  const controlled = ['3h', '4s', '9c', 'Jd', 'Kh'];
  snap.deck = [...snap.deck.filter(c => !controlled.includes(c)), ...controlled];
  db.prepare('UPDATE poker_rooms SET state_json=? WHERE room_id=?').run(JSON.stringify(snap), roomId);
  play('allIn');
  play('call');
  assert.equal(state().players[0].stack, 0);
  // 禁止补非 500 金额
  assert.throws(() => act('A', 'rebuy', { playerId: aId, amount: 300 }), { status: 400 });
  // 正确复活补 500 -> 二世
  act('A', 'rebuy', { playerId: aId, amount: 500 });
  assert.equal(state().players[0].stack, 500);
  assert.equal(state().players[0].reviveCount, 1);
  // 复活后又有筹码，不能再次补码
  assert.throws(() => act('A', 'rebuy', { playerId: aId, amount: 500 }), { status: 400 });
  // 再输一次并复活 -> 三世
  act('A', 'start');
  const snap2 = raw();
  snap2.players[0].holeCards = ['2c', '7d'];
  snap2.players[1].holeCards = ['As', 'Ah'];
  snap2.deck = [...snap2.deck.filter(c => !['2c','7d','As','Ah',...controlled].includes(c)), ...controlled];
  db.prepare('UPDATE poker_rooms SET state_json=? WHERE room_id=?').run(JSON.stringify(snap2), roomId);
  play('allIn');
  play('call');
  assert.equal(state().players[0].stack, 0);
  act('A', 'rebuy', { playerId: aId });
  assert.equal(state().players[0].stack, 500);
  assert.equal(state().players[0].reviveCount, 2);
});

test('AI 除全下外 100% 整 10 下注，且对垃圾牌/公共对有基本牌理判断', async () => {
  const { decideBotAction } = await import('../bot.mjs');
  const styles = ['tight', 'loose', 'balanced', 'caller'];
  const makeState = (botCards, board, currentBet, botStreetBet, potOther, stack = 500, style = 'balanced') => {
    const bot = { playerId: 'b1', name: 'AI', isBot: true, style, status: 'active', inHand: true, folded: false, allIn: false, stack, streetBet: botStreetBet, handBet: botStreetBet + 20, holeCards: botCards };
    const opp = { playerId: 'p1', name: 'P1', isBot: false, status: 'active', inHand: true, folded: false, allIn: false, stack: 500, streetBet: currentBet, handBet: potOther, holeCards: ['??', '??'] };
    return {
      state: {
        config: { initial: 500, smallBlind: 5, bigBlind: 10, autoBlind: true, allowRebuy: true },
        dealerId: 'p1', sbId: 'p1', bbId: 'b1',
        street: board.length === 0 ? '翻牌前' : board.length === 3 ? '翻牌' : board.length === 4 ? '转牌' : '河牌',
        communityCards: board,
        currentBet,
        minRaiseDelta: Math.max(10, currentBet),
        raiseLocked: [],
        currentActorId: 'b1',
        players: [opp, bot]
      },
      bot
    };
  };

  // 1) 120 轮多风格多街抽样：所有非 allIn 的 bet 目标必须严格为 10 的倍数
  const boards = [[], ['Qd', '8s', '3c'], ['Qd', '8s', '3c', 'Kh'], ['Qd', '8s', '3c', 'Kh', '2s']];
  const sampleHands = [['As', 'Ah'], ['Ks', 'Qs'], ['Js', 'Ts'], ['9h', '9d'], ['Ac', '5c'], ['8d', '7d']];
  let betCount = 0;
  for (let i = 0; i < 120; i++) {
    const style = styles[i % 4];
    const board = boards[i % 4];
    const hole = sampleHands[i % sampleHands.length];
    const curBet = board.length === 0 ? (i % 3 === 0 ? 10 : 30) : (i % 2 === 0 ? 0 : 40);
    const { state, bot } = makeState(hole, board, curBet, board.length === 0 ? 10 : 0, 57 + (i % 13) * 7, 480, style);
    const move = decideBotAction(state, bot);
    if (move.type === 'bet') {
      betCount++;
      assert.equal(move.payload.target % 10, 0, `AI bet ${move.payload.target} is not a multiple of 10`);
    }
  }
  assert.ok(betCount > 15, 'AI should make value/semi-bluff bets regularly');

  // 2) 翻牌前 72o 面对大加注应弃牌
  for (const style of styles) {
    const { state, bot } = makeState(['7c', '2d'], [], 50, 10, 50, 500, style);
    const move = decideBotAction(state, bot);
    assert.equal(move.type, 'fold', `${style} should fold 72o facing 5x raise`);
  }

  // 3) 河牌仅公共牌对子（8♥5♠ on Q♣J♠A♦9♣9♥）面对大额下注应弃牌
  for (const style of styles) {
    const { state, bot } = makeState(['8h', '5s'], ['Qc', 'Js', 'Ad', '9c', '9h'], 200, 0, 260, 400, style);
    const move = decideBotAction(state, bot);
    assert.equal(move.type, 'fold', `${style} should fold board-pair air facing 200 river bet`);
  }
});

test('线上局主动退桌：局间立即离场、轮到自己/非自己回合中弃牌退桌、重新入座均保持筹码守恒', t => {
  // 1) 局间主动退桌并支持重新入座
  const g1 = table(t, [500, 500, 500]);
  const bId1 = g1.state().players[1].playerId;
  g1.act('B', 'leave', { playerId: bId1 });
  assert.equal(g1.state().players[1].status, 'left');
  assert.equal(g1.state().players[1].finalChips, 500);
  assert.equal(g1.state().players[1].stack, 0);
  // B 之后可重新一键入座
  g1.act('B', 'add', { name: 'B' });
  assert.equal(g1.state().players.filter(p => p.status !== 'left' && p.name === 'B').length, 1);

  // 2) 单挑中轮到自己时主动退桌 -> 立即弃牌结算并退桌
  const g2 = table(t, [500, 500]);
  g2.act('A', 'start');
  assert.equal(g2.turn().name, 'A');
  g2.act('A', 'leave', { playerId: g2.state().players[0].playerId });
  assert.equal(g2.state().street, null);
  assert.equal(g2.state().players[0].status, 'left');
  assert.equal(g2.state().players[0].finalChips, 495);
  assert.equal(g2.state().players[1].stack, 505);

  // 3) 单挑中非自己回合主动退桌 -> 同样立即弃牌结算并退桌
  const g3 = table(t, [500, 500]);
  g3.act('A', 'start');
  assert.equal(g3.turn().name, 'A');
  g3.act('B', 'leave', { playerId: g3.state().players[1].playerId });
  assert.equal(g3.state().street, null);
  assert.equal(g3.state().players[1].status, 'left');
  assert.equal(g3.state().players[1].finalChips, 490);
  assert.equal(g3.state().players[0].stack, 510);

  // 4) 三人局中非当前行动者退桌 -> 立刻弃牌不卡流程，其余两人打完本手后自动离场
  const g4 = table(t, [500, 500, 500]);
  g4.act('A', 'start');
  // 3人局：A=D, B=SB(5), C=BB(10)，翻牌前先轮到 A
  assert.equal(g4.turn().name, 'A');
  g4.act('B', 'leave', { playerId: g4.state().players[1].playerId });
  assert.equal(g4.state().players[1].folded, true);
  assert.equal(g4.state().players[1].leaveAfterHand, true);
  assert.equal(g4.turn().name, 'A');
  // A 弃牌 -> C 收池，B 本手结束后自动变成 left 封存 495
  g4.play('fold');
  assert.equal(g4.state().street, null);
  assert.equal(g4.state().players[1].status, 'left');
  assert.equal(g4.state().players[1].finalChips, 495);
  assert.equal(g4.state().players[2].stack, 505);
});
