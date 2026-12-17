import { randomInt } from 'node:crypto';
import { cardToInt, evaluateSevenCards, fastScoreSeven, rankOf } from './evaluator.mjs';
import { bettingOptions } from './onlineEngine.mjs';

const PERSONALITIES = {
  tight:    { openMin: 56, callRaiseMin: 61, threeBetMin: 80, cbetFreq: 0.70, semiBluff: 0.52, riverBluff: 0.10, trapFreq: 0.16, callOffset: 0.035, raiseAgg: 0.72 },
  loose:    { openMin: 44, callRaiseMin: 50, threeBetMin: 73, cbetFreq: 0.78, semiBluff: 0.68, riverBluff: 0.20, trapFreq: 0.10, callOffset: -0.02, raiseAgg: 0.80 },
  balanced: { openMin: 50, callRaiseMin: 56, threeBetMin: 76, cbetFreq: 0.66, semiBluff: 0.54, riverBluff: 0.13, trapFreq: 0.20, callOffset: 0.01,  raiseAgg: 0.68 },
  caller:   { openMin: 52, callRaiseMin: 44, threeBetMin: 83, cbetFreq: 0.44, semiBluff: 0.28, riverBluff: 0.05, trapFreq: 0.30, callOffset: -0.045, raiseAgg: 0.42 }
};

const roll = () => randomInt(10000) / 10000;
const livePlayer = p => p.inHand && !p.folded;

// All non-all-in bot bets/raises snap strictly to multiples of 10.
export function snapBetToTen(rawTarget, min, max) {
  const min10 = Math.ceil(min / 10) * 10;
  let target = Math.round(rawTarget / 10) * 10;
  if (target < min10) target = min10;
  if (target >= max) return null;
  return target;
}

export function preflopScore(cards) {
  const r1 = rankOf(cards[0]);
  const r2 = rankOf(cards[1]);
  const high = Math.max(r1, r2);
  const low = Math.min(r1, r2);
  const suited = cards[0][1] === cards[1][1];
  if (high === low) {
    const pairScores = [0, 0, 44, 46, 49, 53, 57, 62, 67, 73, 79, 85, 91, 95, 99];
    return pairScores[high];
  }
  const highBase = [0, 0, 5, 7, 9, 11, 13, 15, 18, 21, 25, 29, 34, 40, 47][high];
  const lowBase = (low - 2) * 1.9;
  const gap = high - low;
  let score = highBase + lowBase;
  if (suited) score += 7;
  if (gap === 1) score += 6;
  else if (gap === 2) score += 3;
  else if (gap === 3) score += 1;
  else score -= Math.min(11, (gap - 3) * 2.4);
  if (high === 14 && low >= 10) score += 6 + (low - 10) * 1.5;
  else if (high === 13 && low >= 10) score += 4 + (low - 10);
  else if (high === 12 && low >= 10) score += 3;
  // Wheel suited Aces (A5s-A2s) play well postflop
  if (high === 14 && low <= 5 && suited) score += 5;
  return Math.max(8, Math.min(90, Math.round(score)));
}

function getRelativePosition(state, bot) {
  const seated = state.players.filter(livePlayer);
  if (seated.length <= 2) return bot.playerId === state.dealerId ? 1 : 0;
  const dIdx = state.players.findIndex(p => p.playerId === state.dealerId);
  const order = [...state.players.slice(dIdx + 1), ...state.players.slice(0, dIdx + 1)].filter(livePlayer);
  const myIdx = order.findIndex(p => p.playerId === bot.playerId);
  if (myIdx < 0) return 0.5;
  return myIdx / Math.max(1, order.length - 1);
}

function analyzePostflop(holeCards, boardCards) {
  const all = [...holeCards, ...boardCards];
  const evalHero = evaluateSevenCards(all);
  const holeRanks = holeCards.map(rankOf).sort((a, b) => b - a);
  const boardRanks = boardCards.map(rankOf).sort((a, b) => b - a);
  const boardCount = new Map();
  for (const r of boardRanks) boardCount.set(r, (boardCount.get(r) || 0) + 1);
  const topBoard = boardRanks[0];
  const isPocketPair = holeRanks[0] === holeRanks[1];
  const matchedRanks = holeRanks.filter(r => boardCount.has(r));

  // Detect board-only made hand (e.g., board has 9-9 and hero has 8-5 => pair is ONLY on board)
  const boardPairs = [...boardCount.values()].filter(v => v >= 2).length;
  const boardTrips = [...boardCount.values()].some(v => v >= 3);
  let boardOnly = false;
  if (boardCards.length === 5) {
    const boardScore = fastScoreSeven(boardCards.map(cardToInt));
    if (evalHero.score === boardScore) boardOnly = true;
  }
  const onlyBoardPair = evalHero.category === 1 && !isPocketPair && matchedRanks.length === 0 && boardPairs >= 1;
  const onlyBoardTwoPair = evalHero.category === 2 && !isPocketPair && matchedRanks.length === 0 && boardPairs >= 2;
  const onlyBoardTrips = evalHero.category === 3 && matchedRanks.length === 0 && boardTrips;

  const isOverpair = isPocketPair && holeRanks[0] > topBoard && evalHero.category === 1;
  const isTopPair = !isPocketPair && matchedRanks.includes(topBoard) && evalHero.category === 1;
  const topPairGoodKicker = isTopPair && (holeRanks[0] === topBoard ? holeRanks[1] >= 10 : holeRanks[0] >= 11);
  const isStrongMade = evalHero.category >= 2 && !onlyBoardTwoPair && !onlyBoardTrips && !boardOnly;

  // True hero-involved draws (Flop / Turn only)
  let flushDraw = false;
  let nutFlushDraw = false;
  let straightOuts = 0;
  if (boardCards.length < 5) {
    for (const s of 'shdc') {
      const heroSuitCards = holeCards.filter(c => c[1] === s);
      if (heroSuitCards.length === 0) continue;
      const totalSuit = all.filter(c => c[1] === s).length;
      if (totalSuit === 4) {
        flushDraw = true;
        if (heroSuitCards.some(c => c[0] === 'A' || c[0] === 'K')) nutFlushDraw = true;
      }
    }
    const existingRanks = new Set(all.map(rankOf));
    const boardRankSet = new Set(boardRanks);
    const hasStraight = set => {
      for (let hi = 14; hi >= 5; hi--) {
        let ok = true;
        for (let k = 0; k < 5; k++) {
          const r = hi - k === 1 ? 14 : hi - k;
          if (!set.has(r)) { ok = false; break; }
        }
        if (ok) return true;
      }
      return false;
    };
    if (!hasStraight(existingRanks)) {
      for (let r = 2; r <= 14; r++) {
        if (existingRanks.has(r)) continue;
        const withHero = new Set(existingRanks);
        withHero.add(r);
        const boardOnlySet = new Set(boardRankSet);
        boardOnlySet.add(r);
        if (hasStraight(withHero) && !hasStraight(boardOnlySet)) {
          straightOuts += 4;
        }
      }
    }
  }
  const drawOuts = (flushDraw ? 9 : 0) + Math.min(8, straightOuts);
  return {
    category: evalHero.category,
    score: evalHero.score,
    boardOnly: boardOnly || onlyBoardPair || onlyBoardTwoPair || onlyBoardTrips,
    onlyBoardPair,
    isOverpair,
    isTopPair,
    topPairGoodKicker,
    isStrongMade,
    flushDraw,
    nutFlushDraw,
    drawOuts
  };
}

// Fast Monte Carlo equity vs opponents, with range-weighting when facing aggression
function estimateEquity(holeCards, boardCards, oppCount, aggressionWeight, trials = 200) {
  const used = new Set([...holeCards, ...boardCards].map(cardToInt));
  const deck = [];
  for (let c = 0; c < 52; c++) {
    if (!used.has(c)) deck.push(c);
  }
  const heroInts = holeCards.map(cardToInt);
  const boardInts = boardCards.map(cardToInt);
  const needBoard = 5 - boardInts.length;
  const numOpps = Math.max(1, Math.min(oppCount, 6));
  const heroHand = new Int32Array(7);
  const oppHand = new Int32Array(7);
  const oppAlt = new Int32Array(7);
  heroHand[0] = heroInts[0];
  heroHand[1] = heroInts[1];

  let wins = 0;
  let ties = 0;
  const n = deck.length;
  const extraOppCards = aggressionWeight > 0.05 ? 2 : 0;
  const drawCount = needBoard + numOpps * 2 + extraOppCards;

  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < drawCount && i < n; i++) {
      const j = i + Math.floor(Math.random() * (n - i));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    let idx = 0;
    for (let b = 0; b < boardInts.length; b++) {
      heroHand[2 + b] = oppHand[2 + b] = oppAlt[2 + b] = boardInts[b];
    }
    for (let b = boardInts.length; b < 5; b++) {
      const card = deck[idx++];
      heroHand[2 + b] = oppHand[2 + b] = oppAlt[2 + b] = card;
    }
    const hScore = fastScoreSeven(heroHand, 7);
    let bestOpp = -1;
    for (let o = 0; o < numOpps; o++) {
      oppHand[0] = deck[idx++];
      oppHand[1] = deck[idx++];
      let oScore = fastScoreSeven(oppHand, 7);
      // Weight the primary aggressor's range toward stronger holdings when facing a bet
      if (o === 0 && extraOppCards && Math.random() < aggressionWeight && idx + 1 < n) {
        oppAlt[0] = deck[idx++];
        oppAlt[1] = deck[idx++];
        const altScore = fastScoreSeven(oppAlt, 7);
        if (altScore > oScore) oScore = altScore;
      }
      if (oScore > bestOpp) bestOpp = oScore;
    }
    if (hScore > bestOpp) wins++;
    else if (hScore === bestOpp) ties++;
  }
  return (wins + ties * 0.5) / trials;
}

export function decideBotAction(state, bot) {
  const { need, min, max, canRaise, canAllIn } = bettingOptions(state, bot);
  const pot = state.players.reduce((sum, p) => sum + p.handBet, 0);
  const bb = Math.max(1, state.config.bigBlind);
  const potOdds = need > 0 ? need / (pot + need) : 0;
  const spr = bot.stack / Math.max(pot, bb);
  const style = PERSONALITIES[bot.style] || PERSONALITIES.balanced;
  const oppCount = Math.max(1, state.players.filter(p => livePlayer(p) && p.playerId !== bot.playerId).length);
  const pos = getRelativePosition(state, bot);
  const action = (type, target) => ({ type, payload: { playerId: bot.playerId, ...(target !== undefined && { target }) } });

  const makeBetOrRaise = (rawTarget, allowAllInFallback) => {
    if (!canRaise || max <= state.currentBet) return null;
    // Commit cleanly instead of leaving tiny crumbs behind
    if (rawTarget >= max * 0.82 || (max - rawTarget <= bb * 1.5 && rawTarget >= min)) {
      return allowAllInFallback && canAllIn ? action('allIn') : null;
    }
    const snapped = snapBetToTen(rawTarget, min, max);
    if (snapped === null) {
      return allowAllInFallback && canAllIn ? action('allIn') : null;
    }
    return action('bet', snapped);
  };

  // ==================== PREFLOP ====================
  if (state.communityCards.length === 0) {
    const score = preflopScore(bot.holeCards);
    const posBonus = (pos - 0.5) * 12;
    const multiwayPenalty = Math.max(0, oppCount - 2) * 2.5;
    const effScore = score + posBonus - multiwayPenalty + (roll() - 0.5) * 5;
    const isUnopened = state.currentBet <= bb;
    const facingBigRaise = state.currentBet >= bb * 4.5 || need >= bot.stack * 0.35;
    const facingShove = need >= bot.stack * 0.65 || state.currentBet >= bb * 12;

    if (isUnopened) {
      // Unopened or limped pot
      if (effScore >= style.openMin) {
        const openMult = 2.5 + (oppCount > 2 ? 0.5 : 0) + (roll() < 0.35 ? 0.5 : 0);
        const openTarget = Math.max(min, bb * openMult);
        // Occasionally trap AA/KK by limping (10%) when short/heads-up, mostly open-raise
        if (canRaise && !(score >= 95 && roll() < style.trapFreq * 0.5)) {
          const bet = makeBetOrRaise(openTarget, score >= 82);
          if (bet) return bet;
        }
        return need ? action('call') : action('check');
      }
      if (!need) return action('check');
      // Cheap SB limp/complete with speculative cards
      if (need <= bb * 0.6 && effScore >= style.openMin - 14) return action('call');
      return action('fold');
    }

    // Facing a raise preflop
    if (facingShove) {
      // Only call/jam huge preflop shoves with real premiums (or short-stack desperation)
      const shoveCutoff = bot.stack <= bb * 8 ? 64 : 78;
      if (score >= shoveCutoff) return need >= bot.stack ? action('allIn') : action('call');
      return action('fold');
    }

    if (facingBigRaise) {
      if (score >= 86 && canRaise && roll() < 0.72) {
        const fourBet = makeBetOrRaise(state.currentBet * 2.5, true);
        if (fourBet) return fourBet;
      }
      if (score >= style.callRaiseMin + 12) return action('call');
      return action('fold');
    }

    // Facing standard open raise (2x - 4x BB)
    if (effScore >= style.threeBetMin && canRaise && roll() < style.raiseAgg) {
      const threeBet = makeBetOrRaise(state.currentBet * 2.8 + (pos < 0.5 ? bb : 0), score >= 85);
      if (threeBet) return threeBet;
    }
    const callThreshold = style.callRaiseMin + Math.max(0, (need / bb - 2) * 3.5);
    if (effScore >= callThreshold) return action('call');
    // Speculative implied-odds call for small pocket pairs / suited connectors in position
    if (pos >= 0.6 && spr >= 6 && need <= bb * 3 && score >= 46 && roll() < 0.65) return action('call');
    return action('fold');
  }

  // ==================== POSTFLOP ====================
  const streetIdx = state.communityCards.length === 3 ? 1 : state.communityCards.length === 4 ? 2 : 3;
  const info = analyzePostflop(bot.holeCards, state.communityCards);
  const betToPot = need / Math.max(pot - need, bb);
  const aggWeight = need > 0
    ? Math.min(0.88, betToPot * 0.62 + (streetIdx === 3 ? 0.24 : 0.10))
    : 0.0;
  let equity = estimateEquity(bot.holeCards, state.communityCards, oppCount, aggWeight, 220);

  // Penalize board-only hands (e.g. board pair with junk hole cards) so bot won't overvalue them
  if (info.boardOnly) {
    equity = Math.min(equity, streetIdx === 3 ? 0.24 : 0.30);
  }
  // Small implied-odds lift on Flop/Turn for genuine hero draws
  const drawBonus = streetIdx < 3 && info.drawOuts >= 8 ? (streetIdx === 1 ? 0.08 : 0.05) : 0;
  const effEquity = Math.min(0.99, equity + drawBonus);

  // ---- CASE 1: CHECKED TO BOT (need === 0) ----
  if (need === 0) {
    // Monster / strong value hand
    if (equity >= 0.78 || (info.isStrongMade && equity >= 0.68)) {
      // Occasional slow-play trap on dry Flop/Turn
      if (streetIdx < 3 && roll() < style.trapFreq) return action('check');
      const frac = streetIdx === 3 ? (0.65 + roll() * 0.35) : (0.50 + roll() * 0.25);
      const valBet = makeBetOrRaise(Math.max(bb, pot * frac), equity >= 0.80);
      if (valBet) return valBet;
      return action('check');
    }

    // Solid value (overpair / top pair good kicker / good equity)
    if (equity >= 0.58 && !info.boardOnly) {
      if (roll() < style.cbetFreq) {
        const frac = streetIdx === 3 ? 0.45 : (0.40 + roll() * 0.22);
        const valBet = makeBetOrRaise(Math.max(bb, pot * frac), false);
        if (valBet) return valBet;
      }
      return action('check');
    }

    // Medium showdown value (weak top pair / mid pair): mix thin bet and pot control
    if (equity >= 0.46 && !info.boardOnly) {
      if (streetIdx < 3 && pos >= 0.5 && roll() < 0.32) {
        const smallBet = makeBetOrRaise(Math.max(bb, pot * 0.35), false);
        if (smallBet) return smallBet;
      }
      return action('check');
    }

    // Semi-bluff strong draws on Flop/Turn
    if (streetIdx < 3 && info.drawOuts >= 8 && roll() < style.semiBluff) {
      const frac = 0.48 + roll() * 0.18;
      const semi = makeBetOrRaise(Math.max(bb, pot * frac), false);
      if (semi) return semi;
    }

    // Credible occasional bluff in position / heads-up (never reckless all-in with air)
    const bluffChance = streetIdx === 3 ? style.riverBluff : style.riverBluff * 0.85;
    if (oppCount <= 2 && pos >= 0.5 && roll() < bluffChance) {
      const frac = 0.40 + roll() * 0.20;
      const bluffBet = makeBetOrRaise(Math.max(bb, pot * frac), false);
      if (bluffBet) return bluffBet;
    }

    return action('check');
  }

  // ---- CASE 2: FACING A BET OR RAISE (need > 0) ----
  const requiredEquity = potOdds + style.callOffset + (streetIdx === 3 && betToPot >= 0.75 ? 0.06 : 0);

  // Monster hand -> value raise or trap
  if (equity >= 0.78 || (info.isStrongMade && equity >= 0.72)) {
    if (canRaise && (streetIdx === 3 || roll() >= style.trapFreq)) {
      const raiseTarget = state.currentBet + Math.max(state.minRaiseDelta, (pot + need) * (0.60 + roll() * 0.25));
      const raised = makeBetOrRaise(raiseTarget, true);
      if (raised) return raised;
    }
    return need >= bot.stack ? action('allIn') : action('call');
  }

  // Strong draw semi-bluff raise on Flop/Turn when deep enough
  if (streetIdx < 3 && info.drawOuts >= 9 && canRaise && spr >= 1.5 && betToPot <= 0.85 && roll() < style.semiBluff * 0.45) {
    const raiseTarget = state.currentBet + Math.max(state.minRaiseDelta, pot * 0.65);
    const semiRaise = makeBetOrRaise(raiseTarget, info.drawOuts >= 12);
    if (semiRaise) return semiRaise;
  }

  // Disciplined river fold with board-only / weak hands facing real pressure
  if (streetIdx === 3 && info.boardOnly && need >= bb * 2) {
    return action('fold');
  }

  // Pot-odds disciplined call
  if (effEquity >= requiredEquity) {
    // Against massive all-in on River without strong pair+, tighten up
    if (streetIdx === 3 && need >= bot.stack * 0.7 && !info.isStrongMade && !info.isOverpair && !info.topPairGoodKicker && equity < 0.55) {
      return action('fold');
    }
    return need >= bot.stack ? action('allIn') : action('call');
  }

  // Rare float / bluff-raise on Flop by loose player against tiny probe bet
  if (streetIdx === 1 && bot.style === 'loose' && betToPot <= 0.35 && canRaise && roll() < 0.14) {
    const raiseTarget = state.currentBet + Math.max(state.minRaiseDelta, pot * 0.6);
    const bluffRaise = makeBetOrRaise(raiseTarget, false);
    if (bluffRaise) return bluffRaise;
  }

  return action('fold');
}
