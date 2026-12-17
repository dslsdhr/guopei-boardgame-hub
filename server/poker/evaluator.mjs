export const ranks = '23456789TJQKA';
export const rankOf = card => ranks.indexOf(card[0]) + 2;
const names = ['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺','皇家同花顺'];

function five(cards) {
  const counts = new Map();
  for (const c of cards) {
    const r = rankOf(c);
    counts.set(r, (counts.get(r) || 0) + 1);
  }
  // 先按重复次数再按点数排列，恰好也是对子、葫芦和踢脚的比较次序。
  const values = [...counts.keys()].sort((a,b) => counts.get(b)-counts.get(a) || b-a);
  const [a,b] = values;
  const flush = cards.every(c => c[1] === cards[0][1]);
  const straight = values.length === 5 && (a-values[4] === 4 ? a : a === 14 && b === 5 ? 5 : 0);
  let category = 0;
  if (straight && flush) category = straight === 14 ? 9 : 8;
  else if (counts.get(a) === 4) category = 7;
  else if (counts.get(a) === 3 && counts.get(b) === 2) category = 6;
  else if (flush) category = 5;
  else if (straight) category = 4;
  else if (counts.get(a) === 3) category = 3;
  else if (counts.get(a) === 2) category = counts.get(b) === 2 ? 2 : 1;

  const tie = straight ? [straight] : values;
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (tie[i] || 0);
  const top = ranks[tie[0]-2];
  const detail = category === 6 ? top + '带' + ranks[b-2]
    : category === 2 ? top + '和' + ranks[b-2]
    : [1,3,7].includes(category) ? top : top + '最大';
  const label = names[category] + (category === 9 ? '' : '（' + detail + '）');
  return { score, category, label, bestFive:cards };
}

export function evaluateSevenCards(cards) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7 ||
      new Set(cards).size !== cards.length || cards.some(c => !/^[2-9TJQKA][shdc]$/.test(c))) {
    throw new RangeError('需要 5 至 7 张不同的有效扑克牌');
  }
  let best;
  const n = cards.length;
  for (let a=0; a<n-4; a++)
    for (let b=a+1; b<n-3; b++)
      for (let c=b+1; c<n-2; c++)
        for (let d=c+1; d<n-1; d++)
          for (let e=d+1; e<n; e++) {
            const hand = five([cards[a],cards[b],cards[c],cards[d],cards[e]]);
            if (!best || hand.score > best.score) best = hand;
          }
  return best;
}
