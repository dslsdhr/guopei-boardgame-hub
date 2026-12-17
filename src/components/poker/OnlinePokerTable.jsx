import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, ChevronLeft, Coins, Eye, EyeOff, LogOut, Plus, Settings2, Sparkles, Trophy } from 'lucide-react';
import { Dialog, ErrorMessage } from './Controls';
import RoomSettingsModal, { styles } from './RoomSettingsModal';
import PlayingCard from './PlayingCard';
import { GenBadge, generationLabel } from './genBadge';

const poolName = i => (i ? '边池' + i : '主池');
const ready = (p, config) =>
  p.status === 'waiting' ||
  (p.status === 'active' && (p.stack > 0 || (p.isBot && config.allowRebuy)));

// Clockwise oval seat layouts: index 0 is always viewer ("me") at 6 o'clock (bottom center).
// (x, y) = seat pod center %; (cx, cy) = in-front chip stack center % on the felt.
// NO seat sits in the central community-card equator band (y: 37..60), guaranteeing 0 overlap on mobile 412px!
const SEAT_LAYOUTS = {
  1: [{ x: 50, y: 89, cx: 50, cy: 71 }],
  2: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 50, y: 11, cx: 50, cy: 27 }
  ],
  3: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 19, y: 20, cx: 29, cy: 33 },
    { x: 81, y: 20, cx: 71, cy: 33 }
  ],
  4: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 16, y: 26, cx: 27, cy: 36 },
    { x: 50, y: 10, cx: 50, cy: 25 },
    { x: 84, y: 26, cx: 73, cy: 36 }
  ],
  5: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 15, y: 72, cx: 29, cy: 64 },
    { x: 20, y: 18, cx: 30, cy: 31 },
    { x: 80, y: 18, cx: 70, cy: 31 },
    { x: 85, y: 72, cx: 71, cy: 64 }
  ],
  6: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 15, y: 72, cx: 29, cy: 64 },
    { x: 16, y: 25, cx: 28, cy: 36 },
    { x: 50, y: 10, cx: 50, cy: 25 },
    { x: 84, y: 25, cx: 72, cy: 36 },
    { x: 85, y: 72, cx: 71, cy: 64 }
  ],
  7: [
    { x: 50, y: 89, cx: 50, cy: 71 },
    { x: 15, y: 73, cx: 29, cy: 64 },
    { x: 15, y: 27, cx: 27, cy: 36 },
    { x: 34, y: 10, cx: 40, cy: 25 },
    { x: 66, y: 10, cx: 60, cy: 25 },
    { x: 85, y: 27, cx: 73, cy: 36 },
    { x: 85, y: 73, cx: 71, cy: 64 }
  ],
  8: [
    { x: 50, y: 90, cx: 50, cy: 72 },
    { x: 15, y: 73, cx: 29, cy: 64 },
    { x: 15, y: 30, cx: 27, cy: 37 },
    { x: 26, y: 11, cx: 35, cy: 25 },
    { x: 50, y: 9, cx: 50, cy: 24 },
    { x: 74, y: 11, cx: 65, cy: 25 },
    { x: 85, y: 30, cx: 73, cy: 37 },
    { x: 85, y: 73, cx: 71, cy: 64 }
  ],
  9: [
    { x: 50, y: 91, cx: 50, cy: 73 },
    { x: 16, y: 84, cx: 29, cy: 72 },
    { x: 14, y: 66, cx: 28, cy: 62 },
    { x: 14, y: 28, cx: 27, cy: 36 },
    { x: 33, y: 10, cx: 40, cy: 25 },
    { x: 67, y: 10, cx: 60, cy: 25 },
    { x: 86, y: 28, cx: 73, cy: 36 },
    { x: 86, y: 66, cx: 72, cy: 62 },
    { x: 84, y: 84, cx: 71, cy: 72 }
  ]
};

function ChipDiscs({ amount, compact = false }) {
  if (!amount || amount <= 0) {
    return <span className="inline-block size-2.5 rounded-full border border-slate-500/60 bg-slate-700/60 shrink-0" />;
  }
  const color =
    amount >= 300
      ? 'bg-amber-400 border-amber-100'
      : amount >= 100
      ? 'bg-violet-500 border-violet-200'
      : amount >= 30
      ? 'bg-rose-500 border-rose-200'
      : 'bg-sky-500 border-sky-200';
  const count = amount >= 300 ? 3 : amount >= 50 ? 2 : 1;
  return (
    <span className={'inline-flex flex-col-reverse items-center shrink-0 ' + (compact ? 'w-3' : 'w-3.5')} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={
            'block rounded-full border border-dashed shadow-xs ' +
            color +
            (compact ? ' w-2.5 h-1.5 -mt-[3px] first:mt-0' : ' w-3 h-[7px] -mt-[3px] first:mt-0')
          }
        />
      ))}
    </span>
  );
}

function SeatPod({
  p,
  slot,
  state,
  me,
  best,
  revealedHole,
  revealedShowdown,
  showResult,
  hideOwnCards,
  wonAmount
}) {
  const id = p.playerId;
  const isMe = p === me;
  const acting = id === state.currentActorId;
  const isDealer = id === state.dealerId;
  const blindRole = id === state.sbId ? 'SB' : id === state.bbId ? 'BB' : '';

  const statusText = p.leaveAfterHand
    ? '将离场'
    : p.status === 'away'
    ? p.inHand
      ? '下手暂离'
      : '暂离'
    : p.status === 'waiting'
    ? '候场'
    : p.folded
    ? '弃牌'
    : p.allIn
    ? '全下'
    : !p.stack
    ? '已出局'
    : p.lastAction || (p.isBot ? styles[p.style] : '在座');

  const seatCards = p.holeCards || [];
  const shouldHideCard = idx => {
    if (isMe) {
      if (p.revealed && showResult) return false;
      if (hideOwnCards) return true;
      return idx >= revealedHole;
    }
    if (p.revealed) return idx >= revealedShowdown;
    return true;
  };

  return (
    <>
      {/* Player's seat pod on the table edge */}
      <article
        style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
        className={
          'absolute -translate-x-1/2 -translate-y-1/2 z-10 w-[96px] sm:w-[122px] rounded-xl px-1.5 py-1 sm:px-2 sm:py-1.5 ' +
          'border backdrop-blur-sm transition-all ' +
          (wonAmount > 0 && showResult
            ? 'bg-amber-950/90 border-amber-300 ring-2 ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
            : acting
            ? 'bg-emerald-950/92 border-emerald-300 ring-2 ring-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.5)]'
            : p.folded
            ? 'bg-slate-900/72 border-slate-600/50 opacity-60'
            : 'bg-slate-900/86 border-white/18 shadow-md')
        }
      >
        {/* Floating win pill */}
        {wonAmount > 0 && showResult && (
          <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-amber-300 to-yellow-400 px-2 py-[1px] text-[10px] font-black text-amber-950 shadow">
            +{wonAmount}
          </span>
        )}

        {/* Hole cards peeking from top of seat pod */}
        {seatCards.length > 0 && (
          <div className="flex justify-center gap-0.5 -mt-4 mb-0.5">
            {seatCards.map((card, i) => (
              <PlayingCard
                key={`${state.hand}-${i}`}
                card={card}
                size="xs"
                faceDown={shouldHideCard(i)}
                highlight={showResult && best.includes(card)}
                dim={p.folded}
              />
            ))}
          </div>
        )}

        {/* Name + Golden generation badge */}
        <div className="flex items-center justify-center gap-1 min-w-0 text-[11px] sm:text-xs text-white">
          {p.isBot && <Bot size={12} className="shrink-0 text-emerald-300" />}
          <strong className="truncate font-bold" title={p.name}>
            {p.name}
          </strong>
          <GenBadge count={p.reviveCount} size="xs" />
        </div>

        {/* Player's personal chip stack sitting right in front of them */}
        <div className="mt-0.5 flex items-center justify-between gap-1 rounded-lg bg-black/35 px-1.5 py-0.5 text-[11px]">
          <span className="inline-flex items-center gap-1 font-extrabold text-amber-300">
            <ChipDiscs amount={p.status === 'waiting' ? 0 : p.stack} compact />
            <span>{p.status === 'waiting' ? '—' : p.stack}</span>
          </span>
          <span className="truncate text-[10px] text-emerald-100/90 font-medium">
            {acting ? '思考中' : statusText}
          </span>
        </div>

        {/* Blind badge */}
        {blindRole && (
          <span className="absolute -right-1.5 -top-1.5 rounded-md bg-slate-800 border border-white/25 px-1 text-[9px] font-extrabold text-amber-200 leading-4">
            {blindRole}
          </span>
        )}
      </article>

      {/* In-front betting chips & Dealer button pushed onto the green felt */}
      {(p.streetBet > 0 || isDealer) && (
        <div
          key={`${id}:${p.streetBet}:${isDealer}`}
          style={{ left: `${slot.cx}%`, top: `${slot.cy}%` }}
          className="pk-chip-spot absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1 pointer-events-none"
        >
          {isDealer && (
            <span
              title="庄家"
              className="inline-flex items-center justify-center size-5 rounded-full bg-gradient-to-b from-white to-slate-200 border-2 border-slate-800 text-[10px] font-black text-slate-900 shadow-md"
            >
              D
            </span>
          )}
          {p.streetBet > 0 && (
            <span
              className={
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold shadow-md border ' +
                (p.allIn
                  ? 'bg-amber-400 text-amber-950 border-amber-100'
                  : 'bg-slate-950/82 text-amber-200 border-amber-300/45')
              }
            >
              <ChipDiscs amount={p.streetBet} compact />
              <span>{p.streetBet}</span>
            </span>
          )}
        </div>
      )}
    </>
  );
}

function Betting({ me, options, currentBet, bigBlind, pot, submit, busy }) {
  const [amount, setAmount] = useState('');
  const [confirm, setConfirm] = useState(false);
  const { need, min, max, canRaise, canAllIn } = options;
  const send = (type, extra) => submit(type, { playerId: me.playerId, ...extra });
  const snap10 = v => {
    const min10 = Math.ceil(min / 10) * 10;
    const rounded = Math.round(v / 10) * 10;
    const clamped = Math.max(min10, rounded);
    return clamped >= max ? max : clamped;
  };
  const stage = value => {
    setConfirm(false);
    setAmount(String(Math.min(max, value)));
  };
  const target = Number(amount);
  const valid = Number.isSafeInteger(target) && target >= min && target <= max;
  const allIn = () => (confirm ? send('allIn') : setConfirm(true));
  const short = need >= me.stack;
  const chips = bigBlind < 10 ? [5, 10, 20, 50, 100] : [10, 20, 50, 100, 200];

  return (
    <fieldset className="space-y-2 min-w-0" disabled={busy}>
      <div className="grid grid-cols-3 gap-1.5">
        <button className="pk-btn pk-red" onClick={() => send('fold')}>
          弃牌
        </button>
        <button className="pk-btn pk-primary !px-1" onClick={() => (short ? allIn() : send(need ? 'call' : 'check'))}>
          {short && confirm ? '确认跟注全下' : need ? '跟注 +' + Math.min(need, me.stack) : '过牌'}
        </button>
        <button className={'pk-btn !px-1 ' + (confirm ? 'pk-dark' : 'pk-gold')} disabled={!canAllIn} onClick={allIn}>
          {confirm ? '确认全下' : '全下'} {me.stack}
        </button>
      </div>
      {confirm && (
        <button className="w-full text-xs py-1 text-slate-600 underline" onClick={() => setConfirm(false)}>
          取消全下确认
        </button>
      )}
      {canRaise && max >= min ? (
        <>
          <div className="grid grid-cols-5 gap-1.5">
            {chips.map(n => (
              <button
                key={n}
                className="pk-btn !px-0 text-xs"
                onClick={() => stage((target || currentBet) + n)}
              >
                +{n}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[0.5, 1].map(f => (
              <button
                key={f}
                className="pk-btn !px-1 text-xs"
                onClick={() => stage(snap10(currentBet + (pot + need) * f))}
              >
                {f === 1 ? '满池' : '半池'}
              </button>
            ))}
            <button
              className="pk-btn !px-1 text-xs"
              disabled={!amount}
              onClick={() => {
                setConfirm(false);
                setAmount('');
              }}
            >
              清除
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex flex-1 items-center min-w-0 gap-1.5 text-xs text-slate-600">
              <span className="shrink-0">
                最少加到
                <br />
                <b className="text-slate-900">{min}</b>
              </span>
              <input
                aria-label="本轮加注到"
                className="w-0 flex-1 !px-2"
                inputMode="numeric"
                placeholder={String(min)}
                value={amount}
                onChange={e => {
                  if (/^\d*$/.test(e.target.value)) {
                    setConfirm(false);
                    setAmount(e.target.value);
                  }
                }}
              />
            </label>
            <button
              className="pk-btn pk-dark flex-1"
              disabled={!valid}
              onClick={() => (target === max ? allIn() : send('bet', { target }))}
            >
              {target === max && confirm ? '确认全下 ' : '确认加到 '}
              {amount || '…'}
            </button>
          </div>
        </>
      ) : (
        <p className="text-center text-xs text-slate-600">
          {canRaise && !short ? '筹码不足最小加注额，加注须全下' : '本轮仅可跟注或弃牌'}
        </p>
      )}
    </fieldset>
  );
}

function Results({ state, focus, setFocus, canReveal, submit, me, busy, start }) {
  const { pots, showdown, uncalledRefund } = state.lastResult;
  const playerOf = id => state.players.find(p => p.playerId === id);
  const renderName = id => {
    const p = playerOf(id);
    if (!p) return '';
    return (
      <span className="inline-flex items-center gap-1 align-middle">
        <span>{p.name}</span>
        <GenBadge count={p.reviveCount} size="xs" />
      </span>
    );
  };
  return (
    <section className="rounded-2xl bg-white p-3 text-left text-slate-900 text-xs space-y-2 shadow-sm border border-emerald-900/15">
      <h2 className="flex items-center gap-1.5 font-bold text-sm">
        <Trophy size={16} className="text-amber-600" />
        {showdown.length ? '摊牌结果' : '弃牌收池'}
      </h2>
      {pots.map((pot, i) => (
        <div key={i} className="flex flex-wrap gap-x-3 gap-y-1 items-center">
          <b>
            {poolName(i)} · {pot.amount}
          </b>
          {Object.entries(pot.awards).map(([id, n]) => (
            <span key={id} className="inline-flex items-center gap-1 font-bold text-emerald-800">
              {renderName(id)} +{n} {showdown.find(h => h.playerId === id)?.label}
            </span>
          ))}
        </div>
      ))}
      {uncalledRefund && (
        <p className="flex items-center gap-1">
          未跟注退回 · {renderName(uncalledRefund.playerId)} +{uncalledRefund.amount}
        </p>
      )}
      {!!showdown.length && (
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
          {showdown.map(h => (
            <button
              key={h.playerId}
              aria-pressed={focus === h.playerId}
              className={'pk-btn !px-2 ' + (focus === h.playerId ? 'pk-gold' : '')}
              onClick={() => setFocus(h.playerId)}
            >
              <span className="inline-flex items-center gap-1">
                {renderName(h.playerId)} · {h.label}
              </span>
              {h.holeCards.map(card => (
                <PlayingCard
                  key={card}
                  size="sm"
                  card={card}
                  highlight={focus === h.playerId && h.bestFive.includes(card)}
                />
              ))}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        {canReveal && (
          <button
            disabled={busy}
            className="pk-btn pk-gold flex-1"
            onClick={() => submit('reveal', { playerId: me.playerId })}
          >
            亮出我的底牌
          </button>
        )}
        {start}
      </div>
    </section>
  );
}

export default function OnlinePokerTable({ api, currentUser, onClose }) {
  const { room, submit, busy, error, setError, online, leaveRoomView, logout } = api;
  const { state, roomName, code, creatorName, computedPots } = room;
  const { players, hand, street, communityCards, lastResult, config, currentActorId } = state;
  const [modal, setModal] = useState('');
  const [selection, setSelection] = useState(null);
  const [hideHoleCards, setHideHoleCards] = useState(false);

  const self = currentUser.name;
  const owner = creatorName === self;
  const seated = players.filter(p => p.status !== 'left');
  const me = seated.find(p => !p.isBot && p.name === self);
  const actor = seated.find(p => p.playerId === currentActorId);
  const myTurn = !!me && me === actor;
  const pot = players.reduce((n, p) => n + p.handBet, 0);
  const readyCount = seated.filter(p => ready(p, config)).length;
  const winner = lastResult && Object.keys(lastResult.pots[0]?.awards || {})[0];
  const focus = selection?.hand === hand ? selection.id : winner;
  const best = lastResult?.showdown.find(h => h.playerId === focus)?.bestFive || [];
  const canReveal = !!me && winner === me.playerId && !me.revealed && !lastResult?.showdown.length;

  // Map playerId -> total won amount in lastResult for floating +amount badge on the oval table
  const winMap = useMemo(() => {
    const map = {};
    if (!lastResult) return map;
    for (const p of lastResult.pots || []) {
      for (const [id, n] of Object.entries(p.awards || {})) {
        map[id] = (map[id] || 0) + n;
      }
    }
    return map;
  }, [lastResult]);

  // Rotate seated players clockwise so "me" is always anchored at 6 o'clock (bottom center)
  const orderedSeats = useMemo(() => {
    if (!seated.length) return [];
    const idx = me ? seated.indexOf(me) : 0;
    if (idx <= 0) return seated;
    return [...seated.slice(idx), ...seated.slice(0, idx)];
  }, [seated, me]);
  const layout = SEAT_LAYOUTS[Math.min(9, Math.max(1, orderedSeats.length))] || SEAT_LAYOUTS[1];

  // ==================== Sequential 1-by-1 Card Flip Controller ====================
  const [revealState, setRevealState] = useState(() => ({
    hand,
    hole: me?.holeCards?.length || 0,
    board: communityCards.length,
    showdown: lastResult?.showdown?.length ? 2 : 0,
    result: Boolean(lastResult)
  }));

  const prevRef = useRef({
    hand,
    boardLen: communityCards.length,
    hasResult: Boolean(lastResult),
    hadMyCards: Boolean(me?.holeCards?.length)
  });
  const timersRef = useRef([]);
  const schedule = (fn, ms) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
    return t;
  };
  const clearAllTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };
  useEffect(() => () => clearAllTimers(), []);

  const hasResult = Boolean(lastResult);
  const hasShowdown = Boolean(lastResult?.showdown?.length);
  const myCardCount = me?.holeCards?.length || 0;

  useEffect(() => {
    const prev = prevRef.current;
    const handChanged = hand !== prev.hand;
    let boardFinishDelay = 0;

    if (handChanged) {
      clearAllTimers();
      setHideHoleCards(false);
      setRevealState({ hand, hole: 0, board: 0, showdown: 0, result: false });
      if (myCardCount > 0) {
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, hole: Math.max(s.hole, 1) } : s)), 120);
        if (myCardCount > 1) {
          schedule(() => setRevealState(s => (s.hand === hand ? { ...s, hole: Math.max(s.hole, 2) } : s)), 420);
        }
      }
    } else if (myCardCount > 0 && !prev.hadMyCards) {
      setRevealState(s => ({ ...s, hand, hole: 0 }));
      schedule(() => setRevealState(s => (s.hand === hand ? { ...s, hole: Math.max(s.hole, 1) } : s)), 120);
      if (myCardCount > 1) {
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, hole: Math.max(s.hole, 2) } : s)), 420);
      }
    }

    const fromBoard = handChanged ? 0 : prev.boardLen;
    if (communityCards.length > fromBoard) {
      let delay = handChanged && myCardCount > 0 ? 540 : 140;
      for (let k = fromBoard + 1; k <= communityCards.length; k++) {
        // Extra suspense pause before Turn (4th) and River (5th) during multi-street all-in runouts
        if (k > fromBoard + 1 && (k === 4 || k === 5)) delay += 260;
        const step = k;
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, board: Math.max(s.board, step) } : s)), delay);
        boardFinishDelay = delay;
        delay += 350;
      }
    } else if (communityCards.length < fromBoard) {
      setRevealState(s => ({ ...s, hand, board: communityCards.length }));
    }

    if (hasResult && (!prev.hasResult || handChanged)) {
      if (hasShowdown) {
        const base = boardFinishDelay ? boardFinishDelay + 240 : 120;
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, showdown: Math.max(s.showdown, 1) } : s)), base);
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, showdown: Math.max(s.showdown, 2) } : s)), base + 260);
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, result: true } : s)), base + 520);
      } else {
        schedule(() => setRevealState(s => (s.hand === hand ? { ...s, result: true } : s)), boardFinishDelay ? boardFinishDelay + 120 : 0);
      }
    } else if (!hasResult && prev.hasResult) {
      setRevealState(s => ({ ...s, hand, showdown: 0, result: false }));
    }

    prevRef.current = {
      hand,
      boardLen: communityCards.length,
      hasResult,
      hadMyCards: myCardCount > 0
    };
  }, [hand, communityCards.length, hasResult, hasShowdown, myCardCount]);

  // Synchronous hand-change guard prevents 1-frame flash of newly dealt cards before flip starts
  const sameRevealHand = revealState.hand === hand;
  const revealedHole = sameRevealHand ? revealState.hole : 0;
  const revealedBoard = sameRevealHand ? revealState.board : 0;
  const revealedShowdown = sameRevealHand ? revealState.showdown : 0;
  const showResult = sameRevealHand && hasResult ? revealState.result : false;

  const cardsFlipping = revealedBoard < communityCards.length;
  const canToggleHide = !!me && me.holeCards.length === 2 && !me.revealed;
  const isMyCardsHidden = canToggleHide && hideHoleCards;
  const canReviveNow = !!me && !street && me.status === 'active' && me.stack === 0 && config.allowRebuy;
  const nextGenLabel = me ? generationLabel((me.reviveCount || 0) + 1) : '';

  const start = (owner || me) && (
    <button
      className="pk-btn pk-primary flex-1"
      disabled={busy || readyCount < 2}
      onClick={() => submit('start')}
    >
      {lastResult ? '开始下一手' : '开始第 ' + (hand + 1) + ' 手'}
    </button>
  );
  const open = tab => {
    setError('');
    setModal(tab);
  };
  const handleLeaveTable = () => {
    if (!me || busy) return;
    if (me.leaveAfterHand) {
      submit('resume', { playerId: me.playerId });
      return;
    }
    const promptMsg = !me.inHand
      ? `确定主动退出当前牌桌吗？剩余筹码 ${me.stack} 将封存记入本场战绩（之后仍可随时一键重新入座）。`
      : me.allIn
      ? '你本手已全下，退桌将在本手结算后自动生效（赢取的筹码会一并封存）。确定本手后退桌吗？'
      : !me.folded
      ? `确定立即弃牌并退出当前牌桌吗？已投入底池的筹码不退回，剩余筹码 ${me.stack} 将在本手结束后封存。`
      : `你本手已弃牌，确定在本手结束后自动退桌并封存剩余筹码 ${me.stack} 吗？`;
    if (window.confirm(promptMsg)) {
      submit('leave', { playerId: me.playerId });
    }
  };
  const displayPot = lastResult ? lastResult.pots.reduce((n, p) => n + p.amount, 0) : pot;

  return (
    <Dialog full title={roomName} onClose={onClose}>
      <div className="mx-auto flex h-dvh max-w-5xl flex-col bg-[#0b1f1a]">
        {/* Top bar */}
        <header className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-1 shrink-0 bg-[#081713] text-white border-b border-white/10">
          <button className="pk-btn !px-1.5 !bg-transparent !text-emerald-100 shrink-0" onClick={leaveRoomView}>
            <ChevronLeft size={17} />
            房间
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-bold text-sm sm:text-base">{roomName}</h1>
            <div className="text-[11px] text-emerald-300/90 font-semibold truncate">
              #{code} · 线上发牌 · 盲注 {config.smallBlind}/{config.bigBlind}
            </div>
          </div>
          <span
            title={online ? '实时已同步' : '重连中'}
            className={'inline-flex items-center gap-1 text-xs shrink-0 ' + (online ? 'text-emerald-300' : 'text-amber-300')}
          >
            <i className="size-2 rounded-full bg-current" />
            <span className="hidden sm:inline">{online ? '已同步' : '重连中'}</span>
          </span>
          {me && (
            <button
              type="button"
              disabled={busy}
              onClick={handleLeaveTable}
              title={me.leaveAfterHand ? '取消本手后退桌' : '主动退桌并封存筹码'}
              className={
                'pk-btn !px-2 sm:!px-2.5 text-xs shrink-0 ' +
                (me.leaveAfterHand
                  ? '!bg-amber-400/20 hover:!bg-amber-400/30 border border-amber-300/45 !text-amber-200'
                  : '!bg-rose-500/18 hover:!bg-rose-500/28 border border-rose-400/35 !text-rose-200')
              }
            >
              <LogOut size={14} />
              <span>{me.leaveAfterHand ? '取消退桌' : '退桌'}</span>
            </button>
          )}
          <button
            className="pk-btn !px-2 sm:!px-2.5 !bg-white/10 hover:!bg-white/15 !text-white shrink-0"
            onClick={() => open('设置')}
          >
            <Settings2 size={16} />
            设置
          </button>
        </header>

        {/* Main Oval Poker Table Arena */}
        <main className="min-h-0 flex-1 overflow-y-auto px-2 sm:px-4 py-2.5 space-y-2.5">
          <section
            aria-label="德州圆桌"
            className="relative mx-auto w-full max-w-[540px] sm:max-w-[780px] h-[455px] sm:h-[495px] select-none"
          >
            {/* Outer wooden oval rail + emerald green felt */}
            <div className="pk-oval-rail absolute inset-x-[4%] inset-y-[9%] p-[9px] sm:p-[13px]">
              <div className="pk-oval-felt relative w-full h-full flex items-center justify-center">
                <div className="pk-oval-line absolute inset-[12px] sm:inset-[18px] pointer-events-none" />
              </div>
            </div>

            {/* Center Pot & 5 Community Cards */}
            <div className="absolute left-1/2 top-[49%] -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1.5 pointer-events-none">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-black/45 border border-amber-300/30 px-2.5 py-0.5 text-[11px] text-emerald-100 shadow-sm">
                <span className="font-bold">
                  {hand ? '第 ' + hand + ' 手 · ' : ''}
                  {street || (lastResult ? (showResult ? '已结算' : '开牌中…') : '等待开手')}
                </span>
                <span className="opacity-45">|</span>
                <span className="inline-flex items-center gap-1 font-extrabold text-amber-300">
                  <Coins size={12} />
                  底池 {displayPot}
                </span>
              </div>

              <div className="flex items-center justify-center gap-1 sm:gap-2" aria-label="公共牌">
                {Array.from({ length: 5 }, (_, i) => (
                  <PlayingCard
                    key={`${hand}-${i}`}
                    size="board"
                    card={communityCards[i]}
                    faceDown={Boolean(communityCards[i]) && i >= revealedBoard}
                    highlight={showResult && best.includes(communityCards[i])}
                  />
                ))}
              </div>

              {players.some(p => p.inHand && p.allIn) && computedPots.pots.length > 1 && (
                <div className="rounded-full bg-black/40 px-2 py-0.5 text-[10px] text-amber-200 font-semibold">
                  {computedPots.pots.map((p, i) => poolName(i) + ' ' + p.amount).join(' · ')}
                </div>
              )}
            </div>

            {/* Seats + In-front Chips arranged clockwise around the oval */}
            {orderedSeats.map((p, idx) => (
              <SeatPod
                key={p.playerId}
                p={p}
                slot={layout[idx] || layout[0]}
                state={state}
                me={me}
                best={best}
                revealedHole={revealedHole}
                revealedShowdown={revealedShowdown}
                showResult={showResult}
                hideOwnCards={isMyCardsHidden}
                wonAmount={winMap[p.playerId] || 0}
              />
            ))}
          </section>

          {/* Showdown / Settlement breakdown card right beneath the oval table */}
          {lastResult && showResult && (
            <div className="mx-auto max-w-2xl">
              <Results
                {...{ state, focus, canReveal, submit, me, busy, start }}
                setFocus={id => setSelection({ id, hand })}
              />
            </div>
          )}

          {/* Latest action ticker */}
          <div className="mx-auto max-w-2xl">
            <button
              className="w-full min-h-9 rounded-xl bg-white/8 hover:bg-white/12 px-3 py-1.5 text-left text-xs text-emerald-100/85 truncate"
              onClick={() => open('操作记录')}
            >
              {room.recentActions[0]?.message || '查看操作记录'}
            </button>
          </div>
        </main>

        {/* Bottom Personal Dock (Hole Cards + Peek/Hide Toggle + Betting / Revive / Start) */}
        <footer className="pk-footer shrink-0 max-h-[58dvh] overflow-y-auto rounded-t-2xl bg-white p-3 shadow-[0_-6px_22px_rgba(0,0,0,0.35)] space-y-2">
          {!modal && <ErrorMessage error={error} clear={() => setError('')} />}

          {!me && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">{self} · 正在旁观</span>
              <button
                className="pk-btn pk-primary"
                disabled={busy || seated.length >= 9}
                onClick={() => submit('add', { name: self })}
              >
                {seated.length >= 9 ? '座位已满' : street ? '一键入座 · 下手加入' : '一键入座'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            {/* Personal 2 hole cards (clickable to toggle peek/hide) */}
            {me?.holeCards.length > 0 && (
              <button
                type="button"
                disabled={!canToggleHide}
                onClick={() => canToggleHide && setHideHoleCards(v => !v)}
                aria-label={isMyCardsHidden ? '查看我的底牌' : '隐藏我的底牌'}
                title={canToggleHide ? (isMyCardsHidden ? '点击查看底牌' : '点击隐藏底牌') : undefined}
                className="flex gap-1.5 p-0.5 rounded-xl bg-transparent border-0 disabled:opacity-100"
              >
                {me.holeCards.map((card, i) => (
                  <PlayingCard
                    key={`${hand}-${i}`}
                    size="lg"
                    card={card}
                    faceDown={isMyCardsHidden || i >= revealedHole}
                    highlight={showResult && best.includes(card)}
                  />
                ))}
              </button>
            )}

            <div className="flex-1 min-w-0 text-xs text-slate-600 space-y-0.5">
              {me && (
                <p className="flex items-center gap-1 flex-wrap font-semibold text-slate-800">
                  <span className="truncate">{me.name}</span>
                  <GenBadge count={me.reviveCount} size="xs" />
                  <span className="text-slate-500 font-normal">
                    · {me.status === 'waiting' ? '候场' : '筹码 ' + me.stack}
                    {me.folded ? ' · 已弃牌' : ''}
                  </span>
                </p>
              )}
              {me && state.myHandHint && (
                <p className="font-semibold text-slate-900">
                  {isMyCardsHidden
                    ? '底牌已隐藏（防偷窥）'
                    : cardsFlipping
                    ? '正在逐张开牌…'
                    : '当前：' + state.myHandHint}
                </p>
              )}
              <p aria-live="polite" className="font-bold text-emerald-800">
                {myTurn
                  ? '轮到你行动'
                  : actor
                  ? '等待 ' + actor.name + ' 思考…'
                  : canReviveNow
                  ? '筹码已归零 · 可复活补充 500'
                  : readyCount + ' 人可开手' + (readyCount < 2 ? ' · 至少需要 2 人' : '')}
              </p>
            </div>

            {/* Hide / Peek own cards button */}
            {canToggleHide && (
              <button
                type="button"
                aria-pressed={isMyCardsHidden}
                onClick={() => setHideHoleCards(v => !v)}
                className={
                  'pk-btn !px-2.5 text-xs shrink-0 ' +
                  (isMyCardsHidden ? 'pk-gold ring-1 ring-amber-400' : '')
                }
              >
                {isMyCardsHidden ? (
                  <>
                    <Eye size={15} />
                    看牌
                  </>
                ) : (
                  <>
                    <EyeOff size={15} />
                    藏牌
                  </>
                )}
              </button>
            )}

            {owner && actor && !myTurn && !actor.isBot && (
              <button
                className="pk-btn !px-2 max-w-24 text-xs"
                disabled={busy}
                onClick={() => submit('forcePass', { playerId: actor.playerId })}
              >
                房主代过牌/弃牌
              </button>
            )}
            {me && !street && me.status === 'away' && (
              <button className="pk-btn text-xs" onClick={() => open('玩家')}>
                恢复座位
              </button>
            )}
          </div>

          {myTurn && (
            <Betting
              key={hand + street + me.streetBet + ':' + state.currentBet}
              me={me}
              options={state.myOptions}
              currentBet={state.currentBet}
              bigBlind={config.bigBlind}
              {...{ pot, submit, busy }}
            />
          )}

          {!street && (
            <div className="flex flex-wrap gap-2">
              {canReviveNow && (
                <button
                  className="pk-btn flex-1 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 !text-amber-950 font-black shadow-sm"
                  disabled={busy}
                  onClick={() => submit('rebuy', { playerId: me.playerId, amount: 500 })}
                >
                  <Sparkles size={15} />
                  复活补 500（成为{nextGenLabel}）
                </button>
              )}
              {owner && (
                <button
                  className="pk-btn"
                  disabled={busy || seated.length >= 9}
                  onClick={() => open('添加 AI')}
                >
                  <Plus size={15} />
                  添加 AI
                </button>
              )}
              {start}
            </div>
          )}
        </footer>
      </div>

      {modal && (
        <RoomSettingsModal
          initialTab={modal}
          {...{ room, submit, busy, self, logout, leaveRoomView, error }}
          clear={() => setError('')}
          onClose={() => open('')}
        />
      )}
    </Dialog>
  );
}
