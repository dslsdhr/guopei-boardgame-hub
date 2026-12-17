import { computePots, splitPot, requirePoker as check } from './pots.mjs';

export const streets = ['翻牌前','翻牌','转牌','河牌','摊牌结算'];

export function createRoom(sessionId, startedAt, config = {
  initial:500, smallBlind:5, bigBlind:10, autoBlind:true, allowRebuy:true
}) {
  return { sessionId, startedAt, config, hand:0, street:null, dealerId:null, sbId:null, bbId:null, players:[] };
}

export function assertChipConservation(state) {
  let total = 0, accounted = 0;
  for (const p of state.players) {
    const left = p.status === 'left';
    check([p.initial,p.totalRebuy,p.stack,p.streetBet,p.handBet,p.finalChips].every(n =>
      Number.isSafeInteger(n) && n >= 0) && p.streetBet <= p.handBet &&
      (left ? !p.stack : !p.finalChips) && (p.inHand || !p.handBet), '筹码字段异常');
    total += p.initial + p.totalRebuy;
    accounted += (left ? p.finalChips : p.stack) + p.handBet;
  }
  check(Number.isSafeInteger(total) && total === accounted, '筹码核对失败，操作已取消');
  return { ok:true, total, accounted };
}

function positive(n) {
  check(Number.isSafeInteger(n) && n > 0, '请输入正整数筹码');
  return n;
}

function put(p, amount) {
  positive(amount);
  check(amount <= p.stack, '剩余筹码不足');
  p.stack -= amount;
  p.streetBet += amount;
  p.handBet += amount;
  if (!p.stack) p.allIn = true;
}

function clearHand(p) {
  Object.assign(p, { streetBet:0, handBet:0, folded:false, allIn:false, inHand:false });
}

function seat(p, config) {
  p.status = 'active';
  p.initial = p.stack = config.initial;
}

function leave(p) {
  p.status = 'left';
  p.finalChips = p.stack;
  p.stack = 0;
  p.leaveAfterHand = false;
}

function start(s) {
  check(!s.street, '请先结算本手');
  for (const p of s.players) {
    if (p.status === 'waiting') seat(p, s.config);
    p.inHand = p.status === 'active' && p.stack > 0;
  }
  const pos = s.players.findIndex(p => p.playerId === s.dealerId) + 1;
  const seats = [...s.players.slice(pos), ...s.players.slice(0,pos)].filter(p => p.inHand);
  check(seats.length >= 2, '至少需要两位有筹码的在座玩家');
  const [dealer,sb,bb] = seats.length === 2 ? [seats[0], ...seats] : seats;
  s.hand++;
  s.street = streets[0];
  s.dealerId = dealer.playerId;
  s.sbId = sb.playerId;
  s.bbId = bb.playerId;
  if (s.config.autoBlind) {
    put(sb, Math.min(sb.stack,s.config.smallBlind));
    put(bb, Math.min(bb.stack,s.config.bigBlind));
  }
  return '第 ' + s.hand + ' 手 · 庄家 ' + dealer.name +
    (s.config.autoBlind ? ' · ' + sb.name + ' / ' + bb.name + ' 扣盲 ' + sb.streetBet + ' / ' + bb.streetBet : '');
}

function settle(s, winners) {
  check(s.street, '本手尚未开始');
  const { pots, uncalledRefund } = computePots(s.players);
  const player = id => s.players.find(p => p.playerId === id);
  const details = [];
  if (uncalledRefund) {
    const p = player(uncalledRefund.playerId);
    p.stack += uncalledRefund.amount;
    details.push('退回 ' + p.name + ' ' + uncalledRefund.amount);
  }
  const order = s.players.map(p => p.playerId);
  pots.forEach((pot,i) => {
    const selected = pot.eligible.length === 1 ? pot.eligible : winners?.[i];
    const awards = splitPot(pot, selected, order, s.dealerId);
    const entries = Object.entries(awards).map(([id,n]) => {
      player(id).stack += n;
      return player(id).name + ' +' + n;
    });
    details.push((i ? '边池' + i : '主池') + ' ' + entries.join('、'));
  });
  for (const p of s.players) {
    clearHand(p);
    if (p.leaveAfterHand) leave(p);
  }
  s.street = null;
  s.sbId = s.bbId = null;
  return '结算 · ' + (details.join(' · ') || '本手无投入');
}

function act(s, type, data) {
  const { config, players } = s;
  if (type === 'config') {
    for (const field of ['initial','smallBlind','bigBlind']) {
      if (field in data) config[field] = positive(data[field]);
    }
    for (const field of ['autoBlind','allowRebuy']) {
      if (field in data) {
        check(typeof data[field] === 'boolean', '开关无效');
        config[field] = data[field];
      }
    }
    check(config.smallBlind <= config.bigBlind, '小盲不能大于大盲');
    return '更新设置 · 初始 ' + config.initial + ' · 盲注 ' + config.smallBlind + '/' + config.bigBlind +
      (config.autoBlind ? ' · 自动扣盲' : ' · 手动扣盲') + (config.allowRebuy ? ' · 允许补码' : ' · 停用补码');
  }
  if (type === 'start') return start(s);
  if (type === 'settle') return settle(s,data.winners);
  if (type === 'next') {
    check(s.street && s.street !== streets.at(-1), '当前无法推进');
    check(players.filter(p => p.inHand && !p.folded).length > 1, '仅剩一人，请直接收池');
    s.street = streets[streets.indexOf(s.street) + 1];
    for (const p of players) p.streetBet = 0;
    return '进入' + s.street;
  }
  const p = players.find(p => p.playerId === data.playerId);
  check(p && p.status !== 'left', '玩家不存在或已离场');
  const name = p.name;
  if (type === 'leave') {
    if (p.inHand) p.leaveAfterHand = true;
    else leave(p);
    return name + (p.inHand ? ' 将在本手结算后离场' : ' 离场封存');
  }
  check(p.status !== 'waiting', '该玩家正在候场');
  if (type === 'away' || type === 'resume') {
    p.status = type === 'away' ? 'away' : 'active';
    p.leaveAfterHand = false;
    return name + (type === 'away' ? (p.inHand ? ' 下手暂离' : ' 暂离') : ' 恢复上桌');
  }
  if (type === 'rebuy') {
    check(config.allowRebuy, '本场未开启补码');
    const n = positive(data.amount ?? 500);
    p.stack += n;
    p.totalRebuy += n;
    // 已全下的玩家可以补码，但本手不能再次投入。
    return name + ' 补充筹码 +' + n;
  }
  check(s.street && s.street !== streets.at(-1) && p.inHand && !p.folded && !p.allIn, '该玩家当前不可操作');
  check(players.some(q => q !== p && q.inHand && !q.folded), '仅剩一人，请直接收池');
  const max = players.reduce((n,q) => Math.max(n,q.streetBet),0);
  if (type === 'fold') {
    p.folded = true;
    return name + ' 弃牌';
  }
  if (type === 'check') {
    check(p.streetBet === max, '当前需要跟注');
    return name + ' 过牌';
  }
  let amount, label;
  switch (type) {
    case 'bet':
      amount = positive(data.target) - p.streetBet;
      label = ' 加到 ';
      break;
    case 'call':
      amount = Math.min(max - p.streetBet,p.stack);
      label = ' 跟至 ';
      break;
    case 'allIn':
      amount = p.stack;
      label = ' 全下至 ';
      break;
    case 'matchAllIn': {
      const other = players.find(q => q.playerId === data.otherId);
      check(other?.allIn && other.streetBet > p.streetBet, '全下档位已失效');
      amount = Math.min(other.streetBet - p.streetBet, p.stack);
      label = amount < other.streetBet - p.streetBet ? ' 全下跟至 ' : ' 跟至 ' + other.name + ' 全下 ';
      break;
    }
    default: check(false,'未知操作');
  }
  put(p, amount);
  return name + label + p.streetBet + '（+' + amount + '）';
}

export function standings(s) {
  return s.players.map(p => {
    const chips = p.status === 'left' ? p.finalChips : p.stack;
    return { playerId:p.playerId, name:p.name, initial:p.initial, totalRebuy:p.totalRebuy,
      reviveCount:p.reviveCount || 0, chips, net:chips - p.initial - p.totalRebuy };
  });
}

// 所有外部生成的标识和时间由存储层传入，原状态不变。
export function applyAction(before, type, data, { id, now }) {
  let state = structuredClone(before);
  let message, archive;
  if (type === 'archive') {
    check(state.players.length, '当前场次还没有玩家');
    for (const p of state.players) {
      p.stack += p.handBet;
      clearHand(p);
    }
    assertChipConservation(state);
    archive = { sessionId:state.sessionId, startedAt:state.startedAt, endedAt:now,
      hands:state.hand - Number(!!state.street), players:standings(state) };
    message = '结束场次并归档' + (state.street ? ' · 未结算投入已原路退回' : '');
    state = createRoom(id,now,state.config);
  } else if (type === 'add') {
    const name = typeof data.name === 'string' && data.name.trim();
    check(name && name.length <= 32, '请输入 1 至 32 字昵称');
    check(!state.players.some(p => p.status !== 'left' && p.name === name), '昵称已在本桌使用');
    const p = { playerId:id, name, status:'waiting', initial:0, totalRebuy:0, stack:0, finalChips:0 };
    clearHand(p);
    if (!state.street || data.immediate === true) {
      seat(p,state.config);
      p.inHand = !!state.street;
    }
    state.players.push(p);
    message = name + (p.status === 'waiting' ? ' 加入候场' : ' 入座 +' + p.initial);
  } else {
    message = act(state,type,data);
  }
  assertChipConservation(state);
  return { state, message, archive };
}
