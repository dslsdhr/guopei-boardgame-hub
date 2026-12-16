import { useEffect, useState } from 'react';

export default function ActionPanel({ player, highest, tiers, submit, busy }) {
  const [draft,setDraft] = useState('');
  const [confirm,setConfirm] = useState('');
  const [armed,setArmed] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setArmed(true),300);
    return () => clearTimeout(timer);
  },[confirm]);
  const { playerId, streetBet, stack } = player;
  const limit = stack + streetBet;
  const need = highest - streetBet;
  const base = Math.max(streetBet,highest);
  const target = Math.min(limit,draft === '' ? base : Number(draft));
  const amount = Math.max(0,target - streetBet);
  const send = (type, data) => submit(type, { playerId, ...data });
  const callLabel = !need ? '过牌' : need >= stack ? '全下跟注 +' + stack : '跟注 +' + need + '（至 ' + highest + '）';
  const others = tiers.filter(p => p.playerId !== playerId && p.streetBet > streetBet);

  return <fieldset disabled={busy} className="min-w-0 space-y-2">
    <div className="flex justify-between items-center gap-2">
      <b className="truncate text-emerald-900">操作 · {player.name}</b>
      <span className="shrink-0 text-xs text-slate-600">剩余筹码 <b>{stack}</b>　待跟 {need}</span>
    </div>
    {others.length > 0 && <div className="pk-scroll">
      {others.map(p => <button key={p.playerId} className="pk-btn pk-gold text-xs"
        disabled={!!confirm} onClick={() => p.streetBet > limit ? setConfirm('allIn') :
          send('matchAllIn',{otherId:p.playerId})}>跟至 {p.name} 全下 ({p.streetBet})</button>)}
    </div>}
    <div className="flex gap-2">
      {confirm ? <>
        <button className="pk-btn flex-1" onClick={() => { setArmed(false); setConfirm(''); }}>取消</button>
        <button disabled={!armed} className="pk-btn pk-dark flex-[2]" onClick={() => send(confirm)}>
          {confirm === 'fold' ? '确认弃牌' : '确认全下 ' + stack + '，剩 0'}
        </button>
      </> : <>
        <button className="pk-btn pk-primary flex-1 text-[13px]" onClick={() => send(need ? 'call' : 'check')}>{callLabel}</button>
        <button className="pk-btn pk-gold" onClick={() => setConfirm('allIn')}>全下</button>
        <button className="pk-btn pk-red" onClick={() => setConfirm('fold')}>弃牌</button>
      </>}
    </div>
    <fieldset className="min-w-0 space-y-2" disabled={!!confirm}>
      <div className="grid grid-cols-5 gap-1.5">
        {[5,10,20,50,100].map(n => <button key={n} className="pk-btn"
          onClick={() => setDraft(String(Math.min(limit,target+n)))}>+{n}</button>)}
      </div>
      <div className="flex gap-1.5">
        <input type="text" inputMode="numeric" aria-label="本轮加到" value={draft} placeholder="本轮加到" className="flex-1 w-0"
          onChange={e => {
            const value = e.target.value;
            if (/^\d*$/.test(value)) setDraft(value === '' ? '' : String(Math.min(limit,Number(value))));
          }}/>
        <button className="pk-btn" onClick={() => setDraft('')}>清除</button>
        <button className="pk-btn pk-dark max-w-[48%]" disabled={!draft || !amount}
          onClick={() => send('bet',{target})}>确认加到 {target}</button>
      </div>
      <p className="text-center text-xs text-slate-600">
        {draft
          ? <>本轮加到 <b>{target}</b> · 本次投入 <b>{amount}</b> · 操作后剩 <b>{stack-amount}</b></>
          : <>点上方快捷筹码或输入数字暂存加注，确认后一次提交</>}
      </p>
      {draft && target < highest && target < limit && amount > 0 &&
        <p className="text-xs text-amber-800 text-center">低于本轮最高注 {highest}，请和同桌确认。</p>}
    </fieldset>
  </fieldset>;
}
