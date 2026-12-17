import { randomInt } from 'node:crypto';
import { applyAction, assertChipConservation, createRoom, streets } from './engine.mjs';
import { computePots, splitPot, requirePoker as check } from './pots.mjs';
import { evaluateSevenCards, ranks, rankOf } from './evaluator.mjs';

export const REVIVE_AMOUNT = 500;
export const botStyles = { tight:'紧凶', loose:'松凶', balanced:'稳健', caller:'跟注站' };

export function generationLabel(reviveCount) {
  const gen = (reviveCount || 0) + 1;
  if (gen < 2) return '';
  const digits = ['零','一','二','三','四','五','六','七','八','九'];
  if (gen <= 10) return (gen === 10 ? '十' : digits[gen]) + '世';
  if (gen < 20) return '十' + digits[gen % 10] + '世';
  if (gen < 100) {
    const tens = Math.floor(gen / 10);
    const ones = gen % 10;
    return digits[tens] + '十' + (ones ? digits[ones] : '') + '世';
  }
  return gen + '世';
}
const live = p => p.inHand && !p.folded;
const canAct = p => live(p) && !p.allIn;
const byId = (s,id) => s.players.find(p => p.playerId === id);
const ids = players => players.map(p => p.playerId);
const moves = ['fold','check','call','bet','allIn'];

function shuffle() {
  const deck = [...ranks].flatMap(r => [...'shdc'].map(s => r+s));
  for (let i = deck.length-1; i > 0; i--) {
    const j = randomInt(i+1);
    [deck[i],deck[j]] = [deck[j],deck[i]];
  }
  return deck;
}

function idle(state) {
  return Object.assign(state, { deck:[], communityCards:[], lastResult:null,
    pendingToAct:[], currentActorId:null, currentBet:0, minRaiseDelta:state.config.bigBlind, raiseLocked:[] });
}

export function createOnlineRoom(id, now, config) {
  const s = createRoom(id, now, config);
  s.config = { ...s.config, autoBlind:true };
  return idle(s);
}

export function bettingOptions(s, p) {
  const need = Math.max(0, s.currentBet - p.streetBet);
  const max = p.streetBet + p.stack;
  const min = s.currentBet + s.minRaiseDelta;
  const canRaise = !s.raiseLocked.includes(p.playerId) && s.players.some(q => q !== p && canAct(q));
  return { need, max, min, canRaise, canAllIn:max <= s.currentBet || canRaise };
}

function hint(p, board) {
  if (p.holeCards.length !== 2) return '';
  const cards = [...p.holeCards,...board];
  if (cards.length >= 5) return evaluateSevenCards(cards).label;
  const [a,b] = cards.sort((x,y) => rankOf(y)-rankOf(x));
  return a[0] === b[0] ? '一对（' + a[0] + '）' : '高牌（' + a[0] + '最大）';
}

// 仅在此边界构建观看者视图。lastResult 只记录公开摊牌者，弃牌收池仅存分配。
export function sanitizeOnlineState(state, viewerName) {
  const view = structuredClone(state);
  delete view.deck;
  view.myHandHint = '';
  for (const p of view.players) {
    const self = !p.isBot && p.name === viewerName;
    if (self && p.holeCards.length) view.myHandHint = hint(p, view.communityCards);
    if (!self && !p.revealed) p.holeCards = live(p) ? ['??','??'] : [];
    if (self && view.currentActorId === p.playerId) view.myOptions = bettingOptions(view,p);
  }
  return view;
}

function settle(s) {
  const survivors = s.players.filter(live);
  const showdown = [];
  if (survivors.length > 1) {
    while (s.communityCards.length < 5) s.communityCards.push(s.deck.pop());
    for (const p of survivors) {
      p.revealed = true;
      showdown.push({ playerId:p.playerId, holeCards:p.holeCards,
        ...evaluateSevenCards([...p.holeCards, ...s.communityCards]) });
    }
  }
  const { pots, uncalledRefund } = computePots(s.players);
  const scores = new Map(showdown.map(h => [h.playerId,h.score]));
  const details = [];
  if (uncalledRefund) {
    const p = byId(s,uncalledRefund.playerId);
    p.stack += uncalledRefund.amount;
    details.push('退回 ' + p.name + ' ' + uncalledRefund.amount);
  }
  for (const [i,pot] of pots.entries()) {
    const best = Math.max(...pot.eligible.map(id => scores.get(id) ?? 0));
    const winners = pot.eligible.filter(id => (scores.get(id) ?? 0) === best);
    pot.awards = splitPot(pot, winners, ids(s.players), s.dealerId);
    const entries = Object.entries(pot.awards).map(([id,n]) => {
      const p = byId(s,id);
      p.stack += n;
      return p.name + ' +' + n;
    });
    details.push((i ? '边池' + i : '主池') + ' ' + entries.join('、'));
  }
  s.lastResult = { pots, uncalledRefund, showdown };
  s.street = null;
  s.currentActorId = null;
  s.currentBet = 0;
  s.pendingToAct = [];
  s.raiseLocked = [];
  for (const p of s.players) {
    Object.assign(p, { streetBet:0, handBet:0, inHand:false, allIn:false });
    if (p.leaveAfterHand) {
      Object.assign(p, { status:'left', finalChips:p.stack, stack:0, leaveAfterHand:false });
    }
  }
  return ' · 结算 ' + details.join(' · ');
}

function advance(s, afterId) {
  if (s.players.filter(live).length === 1) return settle(s);
  const active = s.players.filter(canAct);
  if (active.length <= 1) {
    // 允许最后一位补齐对手实际投入，不能向已全下者再加注。
    s.currentBet = Math.max(...s.players.filter(live).map(p => p.streetBet));
    s.pendingToAct = ids(active.filter(p => p.streetBet < s.currentBet));
  }
  let message = '';
  if (!s.pendingToAct.length) {
    if (active.length <= 1 || s.street === streets[3]) return settle(s);
    s.street = streets[streets.indexOf(s.street)+1];
    const count = s.communityCards.length ? 1 : 3;
    for (let i=0; i<count; i++) s.communityCards.push(s.deck.pop());
    for (const p of s.players) p.streetBet = 0;
    s.pendingToAct = ids(active);
    s.currentBet = 0;
    s.minRaiseDelta = s.config.bigBlind;
    s.raiseLocked = [];
    afterId = s.dealerId;
    message = ' · 进入' + s.street;
  }
  const pos = s.players.findIndex(p => p.playerId === afterId) + 1;
  const order = [...s.players.slice(pos), ...s.players.slice(0,pos)];
  s.pendingToAct = ids(order.filter(p => s.pendingToAct.includes(p.playerId)));
  s.currentActorId = s.pendingToAct[0];
  return message;
}

function start(before, ctx) {
  const ready = structuredClone(before);
  const revivedBots = [];
  for (const p of ready.players) {
    Object.assign(p, { revealed:false, holeCards:[], folded:false, lastAction:'' });
    if (ready.config.allowRebuy && p.isBot && p.status === 'active' && !p.stack) {
      p.stack = REVIVE_AMOUNT;
      p.totalRebuy += REVIVE_AMOUNT;
      p.reviveCount = (p.reviveCount || 0) + 1;
      revivedBots.push(`${p.name}（${generationLabel(p.reviveCount)}）`);
    }
  }
  // 与筹码台共用候场入座、庄盲轮转、短盲注扣款。
  const { state:s, message } = applyAction(ready,'start',{},ctx);
  idle(s);
  s.deck = shuffle();
  for (const p of s.players.filter(live)) {
    p.holeCards = [s.deck.pop(),s.deck.pop()];
    if (p.streetBet) p.lastAction = (p.playerId === s.sbId ? '小盲 ' : '大盲 ') + p.streetBet;
  }
  s.currentBet = s.config.bigBlind;
  s.pendingToAct = ids(s.players.filter(canAct));
  const reviveNote = revivedBots.length ? ' · 复活 ' + revivedBots.join('、') : '';
  return { state:s, message:message + reviveNote + advance(s,s.bbId) };
}

function move(s, p, type, target) {
  check(p.playerId === s.currentActorId && canAct(p), '还没轮到该玩家');
  const { need, max, min, canRaise } = bettingOptions(s,p);
  if (type === 'fold') {
    p.folded = true;
    p.lastAction = '弃牌';
  } else if (type === 'check') {
    check(!need, '当前需要跟注');
    p.lastAction = '过牌';
  } else {
    if (type === 'call') {
      check(need > 0, '当前无需跟注');
      target = Math.min(max,s.currentBet);
    } else if (type === 'allIn') target = max;
    else check(Number.isSafeInteger(target) && target > s.currentBet && target <= max, '加注目标无效');
    if (target > s.currentBet) {
      check(canRaise, '当前仅可跟注或弃牌');
      check(target >= min || target === max, '最少加到 ' + min);
      if (target >= min) {
        s.minRaiseDelta = target - s.currentBet;
        s.raiseLocked = [];
      }
      s.currentBet = target;
      s.pendingToAct = ids(s.players.filter(q => canAct(q) && q.streetBet < target));
    }
    const amount = target - p.streetBet;
    p.stack -= amount;
    p.handBet += amount;
    p.streetBet = target;
    p.allIn = !p.stack;
    p.lastAction = p.allIn ? '全下 ' + target : type === 'call' ? '跟注 ' + amount : '加到 ' + target;
  }
  s.pendingToAct = s.pendingToAct.filter(id => id !== p.playerId);
  if (!s.raiseLocked.includes(p.playerId)) s.raiseLocked.push(p.playerId);
  return p.name + ' ' + p.lastAction + advance(s,p.playerId);
}

function add(before, bot, data, ctx) {
  const seats = before.players.filter(p => p.status !== 'left');
  check(seats.length < 9,'本桌已满 9 人');
  let name = ctx.actor, style;
  if (bot) {
    style = data.style || Object.keys(botStyles).find(k => !seats.some(p => p.style === k))
      || Object.keys(botStyles)[randomInt(4)];
    check(typeof style === 'string' && Object.hasOwn(botStyles,style),'未知 AI 风格');
    const base = 'AI·' + botStyles[style];
    name = base;
    let suffix = 2;
    while (before.players.some(p => p.name === name)) name = base + suffix++;
  } else check(data.name === undefined || data.name === name,'只能本人入座',403);
  const result = applyAction(before,'add',{ name },ctx);
  Object.assign(result.state.players.at(-1), { isBot:bot, style, holeCards:[], revealed:false, lastAction:'', reviveCount:0 });
  return result;
}

export function applyOnlineAction(before, type, data, ctx) {
  const { actor, creatorName, botTurn = false } = ctx;
  const owner = actor === creatorName && !botTurn;
  check(actor, '请重新验证身份',403);
  if (['archive','config','addBot','removeBot','forcePass','closeRoom'].includes(type)) {
    check(owner,'仅房主可操作',403);
  }
  if (type === 'add' || type === 'addBot') return add(before,type === 'addBot',data,ctx);
  if (type === 'archive' || type === 'closeRoom') {
    const result = applyAction(before,'archive',{},ctx);
    idle(result.state);
    return result;
  }
  if (type === 'config') {
    check(!before.street,'请在两手之间修改设置');
    return applyAction(before,type,{ ...data, autoBlind:true },ctx);
  }
  if (type === 'start') {
    check(owner || before.players.some(p => !p.isBot && p.name === actor && p.status !== 'left'),'请先入座',403);
    const result = start(before,ctx);
    assertChipConservation(result.state);
    return result;
  }
  const s = structuredClone(before);
  const targetId = data.playerId ?? (type === 'forcePass' ? s.currentActorId :
    s.players.find(p => !p.isBot && p.name === actor && p.status !== 'left')?.playerId);
  const p = byId(s,targetId);
  check(p && p.status !== 'left','玩家不存在或已离场');
  const self = !p.isBot && actor === p.name;
  if (type === 'removeBot') {
    check(p.isBot,'仅可移出 AI');
    return applyAction(s,'leave',{ playerId:targetId },ctx);
  }
  if (type === 'rebuy') {
    check(s.config.allowRebuy,'本场未开启复活补码');
    check(self || owner,'只能为自己复活补码',403);
    check(!p.inHand,'本手结束后可复活补码');
    check(p.status !== 'waiting','候场玩家开手时会自动发放筹码');
    check(p.stack === 0,'仅出局清零后可复活补充 500 筹码');
    check(data.amount === undefined || data.amount === REVIVE_AMOUNT,'出局后仅可固定复活补充 500 筹码');
    p.stack += REVIVE_AMOUNT;
    p.totalRebuy += REVIVE_AMOUNT;
    p.reviveCount = (p.reviveCount || 0) + 1;
    if (p.status === 'away') p.status = 'active';
    assertChipConservation(s);
    return { state:s, message:`${p.name} 复活补充 +${REVIVE_AMOUNT}（${generationLabel(p.reviveCount)}）` };
  }
  if (type === 'leave') {
    check(self,'仅可管理本人座位',403);
    if (!p.inHand) return applyAction(s,'leave',{ playerId:targetId },ctx);
    p.leaveAfterHand = true;
    let message = p.name + ' 将在本手结算后退桌';
    if (canAct(p)) {
      if (p.playerId === s.currentActorId) {
        message = move(s,p,'fold').replace(p.name + ' 弃牌', p.name + ' 弃牌退桌');
        if (p.inHand) p.lastAction = '弃牌退桌';
      } else {
        p.folded = true;
        p.lastAction = '弃牌退桌';
        s.pendingToAct = s.pendingToAct.filter(id => id !== p.playerId);
        let tail = '';
        if (s.players.filter(live).length === 1 || s.players.filter(canAct).length <= 1) {
          tail = advance(s,p.playerId);
        }
        message = p.name + ' 弃牌退桌' + tail;
      }
    }
    assertChipConservation(s);
    return { state:s, message };
  }
  if (['away','resume'].includes(type)) {
    check(self,'仅可管理本人座位',403);
    return applyAction(s,type,{ playerId:targetId },ctx);
  }
  if (type === 'reveal') {
    check(self,'只能亮自己的牌',403);
    check(!s.street && s.lastResult && !s.lastResult.showdown.length && !p.revealed &&
      s.lastResult.pots.some(pot => Object.hasOwn(pot.awards,p.playerId)), '仅未摊牌收池的赢家可以亮牌');
    p.revealed = true;
    return { state:s, message:p.name + ' 亮出底牌' };
  }
  const forced = type === 'forcePass';
  if (forced) {
    check(!p.isBot && p.playerId === s.currentActorId,'仅能代当前真人过牌或弃牌',403);
    type = p.streetBet < s.currentBet ? 'fold' : 'check';
  } else {
    check(moves.includes(type),'线上局不支持此操作');
    check(botTurn ? p.isBot && p.name === actor : self,'只能操作自己的手牌',403);
  }
  const message = (forced ? '房主代操作 · ' : '') + move(s,p,type,data.target);
  assertChipConservation(s);
  return { state:s, message };
}
