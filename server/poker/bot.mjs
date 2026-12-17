import { randomInt } from 'node:crypto';
import { evaluateSevenCards, rankOf } from './evaluator.mjs';
import { bettingOptions } from './onlineEngine.mjs';

const personalities = {
  tight:    { threshold:0.48, aggression:0.65, bluff:0.025 },
  loose:    { threshold:0.25, aggression:0.74, bluff:0.13 },
  balanced: { threshold:0.35, aggression:0.42, bluff:0.045 },
  caller:   { threshold:0.16, aggression:0.10, bluff:0.005 }
};
const roll = () => randomInt(10000) / 10000;

function preflop(cards) {
  const [high,low] = cards.map(rankOf).sort((a,b) => b-a);
  if (high === low) return 0.57 + high * 0.03;
  const gap = high-low;
  return (high+low-5)/35 + (cards[0][1] === cards[1][1] ? 0.1 : 0)
    + (gap === 1 ? 0.09 : gap === 2 ? 0.04 : 0) + (high === 14 ? 0.08 : 0);
}

function postflop(cards) {
  const { category } = evaluateSevenCards(cards);
  let strength = [0.13,0.44,0.65,0.8,0.87,0.91,0.96,0.99,1,1][category];
  if (cards.length < 7) {
    if ([...'shdc'].some(suit => cards.filter(c => c[1] === suit).length === 4)) strength += 0.19;
    const ranks = new Set(cards.map(rankOf));
    if (ranks.has(14)) ranks.add(1);
    for (let start=1; start<=10; start++) {
      if ([0,1,2,3,4].filter(i => ranks.has(start+i)).length === 4) {
        strength += 0.12;
        break;
      }
    }
  }
  return Math.min(1,strength);
}

export function decideBotAction(state, bot) {
  const { need, min, max, canRaise } = bettingOptions(state,bot);
  const pot = state.players.reduce((sum,p) => sum+p.handBet,0);
  const odds = need / (pot + need || 1);
  const { threshold, aggression, bluff } = personalities[bot.style] || personalities.balanced;
  const pre = state.communityCards.length === 0;
  const strength = pre ? preflop(bot.holeCards) : postflop([...bot.holeCards,...state.communityCards]);
  const value = strength + (roll()-0.5)*0.16;
  const action = (type, target) => ({ type, payload:{ playerId:bot.playerId, ...(target && { target }) } });
  const strong = value > 0.54 + threshold/3 + odds/3;
  if (canRaise && max > state.currentBet && ((strong && roll() < aggression) || roll() < bluff)) {
    const bb = state.config.bigBlind;
    const size = pre ? Math.round(bb * (2.2+roll()*1.3)) : Math.round((pot+need)*(0.4+roll()*0.5));
    const target = Math.max(min, pre && state.currentBet === bb ? size : state.currentBet+size);
    if (target >= max || (value > 0.88 && roll() < 0.16)) return action('allIn');
    return action('bet',target);
  }
  if (!need) return action('check');
  return action(value >= threshold*0.73 + odds*0.82 ? 'call' : 'fold');
}
