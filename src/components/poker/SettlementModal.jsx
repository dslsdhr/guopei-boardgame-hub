import { useState } from 'react';
import { Dialog, Notice } from './Controls';
import { inferWinners, splitPot } from '../../../server/poker/pots.mjs';

export default function SettlementModal({ room, busy, submit, onClose, ...props }) {
  const { state, computedPots:{ pots, uncalledRefund } } = room;
  const [manual,setManual] = useState({});
  const [multi,setMulti] = useState({});
  const order = state.players.map(p => p.playerId);
  const name = id => state.players.find(p => p.playerId === id)?.name;
  const winners = [];
  for (const [i,pot] of pots.entries()) {
    const inferred = inferWinners(winners[i-1] || [],pot);
    winners.push(pot.eligible.length === 1 ? pot.eligible : manual[i] ?? inferred);
  }
  function choose(i,ids) {
    // 改选上游赢家时，重新推断其后的边池。
    const keep = Object.entries(manual).filter(([k]) => Number(k) < i);
    setManual({ ...Object.fromEntries(keep), [i]:ids });
  }
  return <Dialog title="摊牌结算" onClose={onClose} {...props}>
    <fieldset disabled={busy} className="space-y-3 min-w-0 p-4">
      {uncalledRefund && <div className="rounded-xl bg-amber-50 text-amber-950 p-3">
        无人跟进 · 先退回 {name(uncalledRefund.playerId)} <b>{uncalledRefund.amount}</b>
      </div>}
      {!pots.length && <p>本手没有可分配的底池，可以直接结束。</p>}
      {pots.map((pot,i) => {
        const ids = winners[i];
        const inferred = manual[i] === undefined && ids.length && i > 0;
        const shared = multi[i] ?? (ids.length > 1);
        const awards = ids.length ? splitPot(pot,ids,order,state.dealerId) : {};
        return <section className="pk-card" key={i}>
          <div className="flex justify-between items-center">
            <h3 className="font-bold">{i ? '边池 ' + i : '主池'}　<span className="text-xl">{pot.amount}</span></h3>
            {pot.eligible.length > 1 && <label className="pk-check text-xs">
              <input type="checkbox" checked={shared} onChange={e => {
                setMulti({...multi,[i]:e.target.checked});
                if (!e.target.checked) choose(i,ids.slice(0,1));
              }}/>多人平分</label>}
          </div>
          <div className="flex flex-wrap gap-2 my-2">
            {pot.eligible.map(id => <button className={'pk-btn ' + (ids.includes(id) ? 'pk-selected' : '')}
              key={id} aria-pressed={ids.includes(id)}
              onClick={() => choose(i,!shared ? [id] : ids.includes(id) ? ids.filter(x => x !== id) : [...ids,id])}>
              {name(id)}{ids.includes(id) && ' ✓'}
            </button>)}
          </div>
          <p className="text-xs text-emerald-800">{inferred ? '已自动推断 · ' : ''}
            {ids.length ? Object.entries(awards).map(([id,n]) => name(id) + ' +' + n).join('　') : '请选择赢家'}
          </p>
        </section>;
      })}
      {winners.some(ids => ids.length > 1) && <p className="text-xs text-slate-500">余数从庄家左侧起，按顺时针依次分给并列赢家。</p>}
      <button className="pk-btn pk-primary w-full" disabled={winners.some(ids => !ids.length)}
        onClick={async () => { if (await submit('settle',{winners})) onClose(); }}>
        {pots.length <= 1 ? '确认收池' : '确认分配全部底池'}
      </button>
      <Notice/>
    </fieldset>
  </Dialog>;
}
