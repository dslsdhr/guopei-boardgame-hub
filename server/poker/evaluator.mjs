export const ranks = '23456789TJQKA';
export const suits = 'shdc';
export const rankOf = card => ranks.indexOf(card[0]) + 2;
export const cardToInt = card => (ranks.indexOf(card[0]) << 2) | suits.indexOf(card[1]);
const names = ['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺','皇家同花顺'];

// 13-bit rank-mask lookup tables for O(1) 5-7 card evaluation (matches five().score identically)
const STRAIGHT_HIGH = new Uint8Array(8192);
const TOP5_SCORE = new Int32Array(8192);
for (let mask = 0; mask < 8192; mask++) {
  let sh = 0;
  for (let high = 12; high >= 4; high--) {
    const window = 0x1f << (high - 4);
    if ((mask & window) === window) { sh = high + 2; break; }
  }
  if (!sh && (mask & 0x100f) === 0x100f) sh = 5;
  STRAIGHT_HIGH[mask] = sh;

  let score = 0, picked = 0;
  for (let r = 12; r >= 0 && picked < 5; r--) {
    if (mask & (1 << r)) {
      score = score * 15 + (r + 2);
      picked++;
    }
  }
  while (picked < 5) { score *= 15; picked++; }
  TOP5_SCORE[mask] = score;
}

const RANK_COUNTS = new Int8Array(13);

export function fastScoreSeven(cardInts, len = cardInts.length) {
  RANK_COUNTS.fill(0);
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
  let sc0 = 0, sc1 = 0, sc2 = 0, sc3 = 0;
  let allMask = 0;
  for (let i = 0; i < len; i++) {
    const c = cardInts[i];
    const r = c >> 2;
    const bit = 1 << r;
    RANK_COUNTS[r]++;
    allMask |= bit;
    const s = c & 3;
    if (s === 0) { s0 |= bit; sc0++; }
    else if (s === 1) { s1 |= bit; sc1++; }
    else if (s === 2) { s2 |= bit; sc2++; }
    else { s3 |= bit; sc3++; }
  }
  const flushMask = sc0 >= 5 ? s0 : sc1 >= 5 ? s1 : sc2 >= 5 ? s2 : sc3 >= 5 ? s3 : 0;
  if (flushMask) {
    const sf = STRAIGHT_HIGH[flushMask];
    if (sf) return ((sf === 14 ? 9 : 8) * 15 + sf) * 50625;
  }
  let quad = -1, trip1 = -1, trip2 = -1, pair1 = -1, pair2 = -1;
  for (let r = 12; r >= 0; r--) {
    const cnt = RANK_COUNTS[r];
    if (cnt === 4) { quad = r; }
    else if (cnt === 3) {
      if (trip1 < 0) trip1 = r;
      else if (trip2 < 0) trip2 = r;
    } else if (cnt === 2) {
      if (pair1 < 0) pair1 = r;
      else if (pair2 < 0) pair2 = r;
    }
  }
  if (quad >= 0) {
    let k = 0;
    for (let r = 12; r >= 0; r--) {
      if (r !== quad && RANK_COUNTS[r] > 0) { k = r + 2; break; }
    }
    return ((7 * 15 + (quad + 2)) * 15 + k) * 3375;
  }
  if (trip1 >= 0 && (trip2 >= 0 || pair1 >= 0)) {
    const pair = trip2 > pair1 ? trip2 : pair1;
    return ((6 * 15 + (trip1 + 2)) * 15 + (pair + 2)) * 3375;
  }
  if (flushMask) return 5 * 759375 + TOP5_SCORE[flushMask];
  const st = STRAIGHT_HIGH[allMask];
  if (st) return (4 * 15 + st) * 50625;
  if (trip1 >= 0) {
    let k1 = 0, k2 = 0;
    for (let r = 12; r >= 0; r--) {
      if (r !== trip1 && RANK_COUNTS[r] > 0) {
        if (!k1) k1 = r + 2;
        else { k2 = r + 2; break; }
      }
    }
    return (((3 * 15 + (trip1 + 2)) * 15 + k1) * 15 + k2) * 225;
  }
  if (pair1 >= 0 && pair2 >= 0) {
    let k1 = 0;
    for (let r = 12; r >= 0; r--) {
      if (r !== pair1 && r !== pair2 && RANK_COUNTS[r] > 0) { k1 = r + 2; break; }
    }
    return (((2 * 15 + (pair1 + 2)) * 15 + (pair2 + 2)) * 15 + k1) * 225;
  }
  if (pair1 >= 0) {
    let k1 = 0, k2 = 0, k3 = 0;
    for (let r = 12; r >= 0; r--) {
      if (r !== pair1 && RANK_COUNTS[r] > 0) {
        if (!k1) k1 = r + 2;
        else if (!k2) k2 = r + 2;
        else { k3 = r + 2; break; }
      }
    }
    return ((((1 * 15 + (pair1 + 2)) * 15 + k1) * 15 + k2) * 15 + k3) * 15;
  }
  return TOP5_SCORE[allMask];
}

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
