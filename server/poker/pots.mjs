export function requirePoker(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

// 仅在结算时兑现预览结果。弃牌者贡献筹码，但不能创建分层。
export function computePots(players) {
  const live = players.filter(p => p.inHand !== false && !p.folded);
  const total = players.reduce((sum, p) => sum + p.handBet, 0);
  const pots = [];
  let uncalledRefund = null;
  if (live.length <= 1) {
    if (live.length && total) pots.push({ amount:total, eligible:[live[0].playerId] });
    return { pots, uncalledRefund };
  }

  const [first, second] = [...players].sort((a,b) => b.handBet - a.handBet);
  if (live.includes(first) && first.handBet > second.handBet) {
    uncalledRefund = { playerId:first.playerId, amount:first.handBet - second.handBet };
  }
  const effective = p => p === first && uncalledRefund ? second.handBet : p.handBet;
  const levels = [...new Set(live.map(effective).filter(Boolean))].sort((a,b) => a-b);
  let lower = 0;
  for (const upper of levels) {
    const amount = players.reduce((sum,p) => sum + Math.max(0, Math.min(effective(p),upper) - lower), 0);
    const eligible = live.filter(p => effective(p) >= upper).map(p => p.playerId);
    // 去重后的每个新层级必定至少少一位合格玩家。
    pots.push({ amount, eligible });
    lower = upper;
  }
  // 自由下注允许高注者弃牌。超出最高有效层的弃牌筹码归最上层。
  const excess = players.reduce((sum,p) => sum + Math.max(0, effective(p) - lower), 0);
  if (excess && pots.length) pots.at(-1).amount += excess;
  else if (excess) pots.push({ amount:excess, eligible:live.map(p => p.playerId) });
  return { pots, uncalledRefund };
}

export function inferWinners(previous, pot) {
  return previous.filter(id => pot.eligible.includes(id));
}

export function splitPot(pot, winners, order, dealerId) {
  requirePoker(Array.isArray(winners) && winners.length && new Set(winners).size === winners.length &&
    winners.every(id => pot.eligible.includes(id)), '请为每个池选择有效赢家');
  const start = order.indexOf(dealerId) + 1;
  const clockwise = [...order.slice(start), ...order.slice(0,start)].filter(id => winners.includes(id));
  requirePoker(clockwise.length === winners.length, '赢家座次无效');
  return Object.fromEntries(clockwise.map((id,i) => [
    id, Math.floor(pot.amount / winners.length) + Number(i < pot.amount % winners.length)
  ]));
}
