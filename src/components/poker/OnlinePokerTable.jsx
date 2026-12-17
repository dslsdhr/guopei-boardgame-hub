import { useState } from 'react';
import { Bot, ChevronLeft, Coins, Plus, Settings2, Trophy } from 'lucide-react';
import { Dialog, ErrorMessage } from './Controls';
import RoomSettingsModal, { styles } from './RoomSettingsModal';
import PlayingCard from './PlayingCard';

const poolName = i => i ? '边池' + i : '主池';
const ready = (p, config) => p.status === 'waiting' ||
  (p.status === 'active' && (p.stack > 0 || (p.isBot && config.allowRebuy)));

function Seat({ p, state, me, best }) {
  const id = p.playerId;
  const acting = id === state.currentActorId;
  const role = [['D',state.dealerId],['SB',state.sbId],['BB',state.bbId]]
    .filter(([,pid]) => pid === id).map(([name]) => name).join('/');
  const label = p.leaveAfterHand ? '本手后离场' : p.status === 'away' ? (p.inHand ? '下手暂离' : '暂离')
    : p.status === 'waiting' ? '候场' : p.folded ? '弃牌' : p.allIn ? '全下'
    : !p.stack ? '筹码用完' : p.lastAction || '已入座';
  return <article className={'relative min-w-0 rounded-2xl border p-2.5 sm:p-3 ' +
    (acting ? 'border-emerald-700 bg-emerald-50' : p.folded ? 'bg-slate-100 border-slate-200' : 'bg-white border-slate-200')}>
    {acting && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-emerald-500 motion-safe:animate-pulse"/>}
    <div className="flex items-center gap-1">
      {p.isBot && <Bot size={16} className="shrink-0 text-emerald-800"/>}
      <strong className="truncate" title={p.name}>{p.name}</strong>
      {p === me && <span className="text-xs font-bold text-emerald-800 shrink-0">我</span>}
      {role && <b className="ml-auto rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-white shrink-0">{role}</b>}
    </div>
    <div className="mt-2 flex items-center justify-between gap-1 min-h-10">
      <div className="min-w-0">
        <div className="flex items-center gap-1 font-bold text-base">
          <Coins className="text-amber-700 shrink-0" size={14}/>{p.status === 'waiting' ? '—' : p.stack}
        </div>
        <div className="text-xs text-slate-600">本轮 {p.streetBet}</div>
      </div>
      <div className="flex gap-1">
        {p.holeCards.map((card,i) => <PlayingCard key={i} card={card} size="sm" highlight={best.includes(card)}/>)}
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-1 mt-2 text-[11px]">
      <span className={'rounded-md px-1.5 py-0.5 font-semibold ' +
        (acting ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-700')}>
        {acting ? '行动中' : label}
      </span>
      {acting && p.lastAction && <span className="text-slate-600">{p.lastAction}</span>}
      {p.isBot && <span className="ml-auto text-slate-600">{styles[p.style]}</span>}
    </div>
  </article>;
}

function Betting({ me, options, currentBet, pot, submit, busy }) {
  const [amount,setAmount] = useState('');
  const [confirm,setConfirm] = useState(false);
  const { need, min, max, canRaise, canAllIn } = options;
  const send = (type,extra) => submit(type,{ playerId:me.playerId, ...extra });
  const stage = value => {
    setConfirm(false);
    setAmount(String(Math.min(max, value)));
  };
  const target = Number(amount);
  const valid = Number.isSafeInteger(target) && target >= min && target <= max;
  const allIn = () => confirm ? send('allIn') : setConfirm(true);
  const short = need >= me.stack;
  return <fieldset className="space-y-2 min-w-0" disabled={busy}>
    <div className="grid grid-cols-3 gap-1.5">
      <button className="pk-btn pk-red" onClick={() => send('fold')}>弃牌</button>
      <button className="pk-btn pk-primary !px-1" onClick={() => short ? allIn() : send(need ? 'call' : 'check')}>
        {short && confirm ? '确认跟注全下' : need ? '跟注 +' + Math.min(need,me.stack) : '过牌'}
      </button>
      <button className={'pk-btn !px-1 ' + (confirm ? 'pk-dark' : 'pk-gold')} disabled={!canAllIn} onClick={allIn}>
        {confirm ? '确认全下' : '全下'} {me.stack}
      </button>
    </div>
    {confirm && <button className="w-full text-xs py-1 text-slate-600 underline" onClick={() => setConfirm(false)}>取消全下确认</button>}
    {canRaise && max >= min ? <>
      <div className="grid grid-cols-5 gap-1.5">
        {[5,10,20,50,100].map(n => <button key={n} className="pk-btn !px-0 text-xs"
          onClick={() => stage((target || currentBet) + n)}>+{n}</button>)}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {[0.5,1].map(f => <button key={f} className="pk-btn !px-1 text-xs"
          onClick={() => stage(Math.max(min,currentBet + Math.round((pot+need)*f)))}>
          {f === 1 ? '满池' : '半池'}</button>)}
        <button className="pk-btn !px-1 text-xs" disabled={!amount} onClick={() => { setConfirm(false); setAmount(''); }}>清除</button>
      </div>
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center min-w-0 gap-1.5 text-xs text-slate-600">
          <span className="shrink-0">最少加到<br/><b className="text-slate-900">{min}</b></span>
          <input aria-label="本轮加注到" className="w-0 flex-1 !px-2" inputMode="numeric" placeholder={String(min)}
            value={amount} onChange={e => {
              if (/^\d*$/.test(e.target.value)) { setConfirm(false); setAmount(e.target.value); }
            }}/>
        </label>
        <button className="pk-btn pk-dark flex-1" disabled={!valid}
          onClick={() => target === max ? allIn() : send('bet',{ target })}>
          {target === max && confirm ? '确认全下 ' : '确认加到 '}{amount || '…'}
        </button>
      </div>
    </> : <p className="text-center text-xs text-slate-600">
      {canRaise && !short ? '筹码不足最小加注额，加注须全下' : '本轮仅可跟注或弃牌'}
    </p>}
  </fieldset>;
}

function Results({ state, focus, setFocus, canReveal, submit, me, busy, start }) {
  const { pots, showdown, uncalledRefund } = state.lastResult;
  const name = id => state.players.find(p => p.playerId === id)?.name;
  return <section className="mt-3 rounded-xl bg-white p-3 text-left text-slate-900 text-xs space-y-2">
    <h2 className="flex items-center gap-1.5 font-bold text-sm"><Trophy size={16} className="text-amber-700"/>
      {showdown.length ? '摊牌结果' : '弃牌收池'}</h2>
    {pots.map((pot,i) => <div key={i} className="flex flex-wrap gap-x-3 gap-y-1 items-baseline">
      <b>{poolName(i)} · {pot.amount}</b>
      {Object.entries(pot.awards).map(([id,n]) => <span key={id} className="font-bold text-emerald-800">
        {name(id)} +{n} {showdown.find(h => h.playerId === id)?.label}
      </span>)}
    </div>)}
    {uncalledRefund && <p>未跟注退回 · {name(uncalledRefund.playerId)} +{uncalledRefund.amount}</p>}
    {!!showdown.length && <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
      {showdown.map(h => <button key={h.playerId} aria-pressed={focus === h.playerId}
        className={'pk-btn !px-2 ' + (focus === h.playerId ? 'pk-gold' : '')}
        onClick={() => setFocus(h.playerId)}>
        {name(h.playerId)} · {h.label}
        {h.holeCards.map(card => <PlayingCard key={card} size="sm" card={card} highlight={focus === h.playerId && h.bestFive.includes(card)}/>)}
      </button>)}
    </div>}
    <div className="flex gap-2">
      {canReveal && <button disabled={busy} className="pk-btn pk-gold flex-1"
        onClick={() => submit('reveal',{playerId:me.playerId})}>亮出我的底牌</button>}
      {start}
    </div>
  </section>;
}

export default function OnlinePokerTable({ api, currentUser, onClose }) {
  const { room, submit, busy, error, setError, online, leaveRoomView, logout } = api;
  const { state, roomName, code, creatorName, computedPots } = room;
  const { players, hand, street, communityCards, lastResult, config, currentActorId } = state;
  const [modal,setModal] = useState('');
  const [selection,setSelection] = useState(null);
  const self = currentUser.name;
  const owner = creatorName === self;
  const seated = players.filter(p => p.status !== 'left');
  const me = seated.find(p => !p.isBot && p.name === self);
  const actor = seated.find(p => p.playerId === currentActorId);
  const myTurn = !!me && me === actor;
  const pot = players.reduce((n,p) => n+p.handBet,0);
  const readyCount = seated.filter(p => ready(p,config)).length;
  const winner = lastResult && Object.keys(lastResult.pots[0]?.awards || {})[0];
  const focus = selection?.hand === hand ? selection.id : winner;
  const best = lastResult?.showdown.find(h => h.playerId === focus)?.bestFive || [];
  const canReveal = !!me && winner === me.playerId && !me.revealed && !lastResult.showdown.length;
  const start = (owner || me) && <button className="pk-btn pk-primary flex-1" disabled={busy || readyCount < 2}
    onClick={() => submit('start')}>{lastResult ? '开始下一手' : '开始第 ' + (hand+1) + ' 手'}</button>;
  const open = tab => { setError(''); setModal(tab); };
  return <Dialog full title={roomName} onClose={onClose}>
    <div className="mx-auto flex h-dvh max-w-4xl flex-col px-2 sm:px-4">
      <header className="flex items-center gap-2 py-1 shrink-0">
        <button className="pk-btn !px-1 !bg-transparent shrink-0" onClick={leaveRoomView}><ChevronLeft size={17}/>房间</button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-bold">{roomName}</h1>
          <div className="text-[11px] text-emerald-900 font-semibold">#{code} · 线上发牌</div>
        </div>
        <span className={'text-xs shrink-0 ' + (online ? 'text-emerald-800' : 'text-amber-800')}>{online ? '已同步' : '重连中'}</span>
        <button className="pk-btn !px-2 shrink-0" onClick={() => open('设置')}><Settings2 size={16}/>设置</button>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto px-1 pb-3 space-y-3">
        <section className="bg-radial-[at_50%_0%] from-[#18795c] to-[#0b4237] rounded-2xl text-white p-3 sm:p-4 text-center shadow-sm">
          <div className="flex items-center justify-between text-xs text-emerald-100">
            <b>{hand ? '第 ' + hand + ' 手 · ' : ''}{street || (lastResult ? '已结算' : '等待开手')}</b>
            <span>盲注 {config.smallBlind}/{config.bigBlind}</span>
          </div>
          <div className="flex justify-center items-center gap-1.5 mb-2 font-medium">
            <Coins size={17} className="text-amber-300"/>底池
            <b className="text-2xl text-amber-200">{lastResult ? lastResult.pots.reduce((n,p) => n+p.amount,0) : pot}</b>
          </div>
          <div className="flex justify-center gap-2 sm:gap-3 py-1" aria-label="公共牌">
            {Array.from({length:5},(_,i) => <PlayingCard key={i} card={communityCards[i]} highlight={best.includes(communityCards[i])}/>)}
          </div>
          {computedPots.pots.length > 1 && <p className="text-xs text-emerald-100 mt-2">
            {computedPots.pots.map((p,i) => poolName(i) + ' ' + p.amount).join(' · ')}
          </p>}
          {lastResult && <Results {...{state,focus,canReveal,submit,me,busy,start}} setFocus={id => setSelection({id,hand})}/>}
        </section>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3">
          {seated.map(p => <Seat key={p.playerId} {...{p,state,me,best}}/>)}
        </div>
        <button className="min-h-11 text-left text-xs text-slate-600 w-full" onClick={() => open('操作记录')}>
          {room.recentActions[0]?.message || '查看操作记录'}
        </button>
      </main>
      <footer className="pk-footer shrink-0 max-h-[62dvh] overflow-y-auto rounded-t-2xl bg-white p-3 shadow-[0_-4px_18px_#0f332813] space-y-2">
        {!modal && <ErrorMessage error={error} clear={() => setError('')}/>}
        {!me && <div className="flex items-center justify-between gap-2 text-xs">
          <span>{self} · 正在旁观</span>
          <button className="pk-btn pk-primary" disabled={busy || seated.length >= 9} onClick={() => submit('add',{name:self})}>
            {seated.length >= 9 ? '座位已满' : street ? '一键入座 · 下手加入' : '一键入座'}
          </button>
        </div>}
        <div className="flex items-center gap-2">
          {me?.holeCards.map(card => <PlayingCard key={card} size="lg" card={card} highlight={best.includes(card)}/>)}
          <div className="flex-1 min-w-0 text-xs text-slate-600 space-y-1">
            {me && <p>{me.name} · {me.status === 'waiting' ? '候场' : '剩余 ' + me.stack}{me.folded ? ' · 已弃牌' : ''}</p>}
            {me && state.myHandHint && <p className="font-semibold text-slate-900">当前：{state.myHandHint}</p>}
            <p aria-live="polite" className="font-bold text-emerald-800">
              {myTurn ? '轮到你行动' : actor ? '等待 ' + actor.name + ' 思考…' : readyCount + ' 人可开手' + (readyCount < 2 ? ' · 至少需要 2 人' : '')}
            </p>
          </div>
          {owner && actor && !myTurn && !actor.isBot &&
            <button className="pk-btn !px-2 max-w-24 text-xs" disabled={busy}
              onClick={() => submit('forcePass',{playerId:actor.playerId})}>房主代过牌/弃牌</button>}
          {me && !street && (me.status === 'away' || !me.stack) &&
            <button className="pk-btn text-xs" onClick={() => open('玩家')}>管理座位</button>}
        </div>
        {myTurn && <Betting key={hand + street + me.streetBet + ':' + state.currentBet} me={me}
          options={state.myOptions} currentBet={state.currentBet} {...{pot,submit,busy}}/>}
        {!street && <div className="flex gap-2">
          {owner && <button className="pk-btn" disabled={busy || seated.length >= 9} onClick={() => open('添加 AI')}><Plus size={15}/>添加 AI</button>}
          {start}
        </div>}
      </footer>
    </div>
    {modal && <RoomSettingsModal initialTab={modal} {...{room,submit,busy,self,logout,leaveRoomView,error}}
      clear={() => setError('')} onClose={() => open('')}/>}
  </Dialog>;
}
