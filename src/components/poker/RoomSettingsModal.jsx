import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, Sparkles } from 'lucide-react';
import { Dialog } from './Controls';
import { pokerApi } from './usePokerRoom';
import { GenBadge, generationLabel } from './genBadge';

function AddPlayer({ members, state, submit, self }) {
  const [name,setName] = useState('');
  const [immediate,setImmediate] = useState(false);
  const seated = new Set(state.players.filter(p => p.status !== 'left').map(p => p.name));
  const choices = members.filter(m => !seated.has(m.name));
  return <form className="space-y-3" onSubmit={async e => {
    e.preventDefault();
    if (await submit('add',{name,immediate:!!state.street && immediate})) {
      setName('');
      setImmediate(false);
    }
  }}>
    <label className="pk-label">选择社团成员
      <select value="" onChange={e => setName(e.target.value)}>
        <option value="" disabled>选择成员，或在下方输入昵称</option>
        {choices.map(m => <option key={m.id} value={m.name}>{m.name} · {m.class_name}</option>)}
      </select>
    </label>
    <label className="pk-label">玩家昵称
      <input required value={name} placeholder="输入自定义昵称" maxLength={32} onChange={e => setName(e.target.value)}/>
    </label>
    {!seated.has(self) && <button type="button" className="pk-btn text-xs" onClick={() => setName(self)}>使用我的名字 · {self}</button>}
    {state.street && <label className="pk-check"><input type="checkbox" checked={immediate}
      onChange={e => setImmediate(e.target.checked)}/>本手立即加入</label>}
    <button className="pk-btn pk-primary w-full" disabled={!name.trim() || seated.has(name.trim())}>
      {seated.has(name.trim()) ? '昵称已在使用' : state.street && !immediate ? '加入候场 · 下一手自动入座' : '立即入座 · 初始筹码 ' + state.config.initial}
    </button>
    <p className="text-xs text-slate-500">按顺时针座次依次添加，第一位玩家首手坐庄。</p>
    <div className="flex flex-wrap gap-2">{[...seated].map(n => <span key={n} className="bg-emerald-50 text-emerald-900 text-xs px-2 py-1 rounded-lg">{n}</span>)}</div>
  </form>;
}

export const styles = { tight:'紧凶', loose:'松凶', balanced:'稳健', caller:'跟注站' };

function AddBot({ state, submit, count }) {
  const [style,setStyle] = useState('');
  return <div className="space-y-3">
    <label className="pk-label">AI 风格
      <select value={style} onChange={e => setStyle(e.target.value)}>
        <option value="">自动分配</option>
        {Object.entries(styles).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <button className="pk-btn pk-primary w-full" disabled={count >= 9} onClick={() => submit('addBot',{style})}>
      {count >= 9 ? '座位已满' : state.street ? '添加 AI · 下一手入座' : '+ 添加 AI'}（{count}/9）
    </button>
    <p className="text-xs text-slate-600">真人从房间列表进入后自行入座。移出 AI 请到「玩家」选择对应座位。</p>
  </div>;
}

function Config({ config, submit, version, online }) {
  const [form,setForm] = useState(config);
  const [base,setBase] = useState(version);
  const [saved,setSaved] = useState(false);
  const update = changes => { setForm({...form,...changes}); setSaved(false); };
  return <div className="space-y-3">
    <div className="grid grid-cols-3 gap-2">
      {Object.entries({initial:'初始筹码',smallBlind:'小盲',bigBlind:'大盲'}).map(([k,label]) =>
        <label key={k} className="pk-label">{label}<input inputMode="numeric" value={form[k]}
          onChange={e => { if (/^\d*$/.test(e.target.value)) update({[k]:e.target.value}); }}/></label>)}
    </div>
    <div className="grid grid-cols-3 gap-2">
      {[[2,5],[5,10],[10,20]].map(([smallBlind,bigBlind]) => <button key={smallBlind}
        className={'pk-btn ' + (+form.smallBlind === smallBlind && +form.bigBlind === bigBlind ? 'pk-selected' : '')}
        onClick={() => update({smallBlind,bigBlind})}>{smallBlind} / {bigBlind}</button>)}
    </div>
    {Object.entries(online ? {allowRebuy:'允许出局清零后复活补 500（获二世/三世金标，AI 自动复活）'} :
      {autoBlind:'开手自动扣盲注',allowRebuy:'允许随时免费补码'}).map(([k,label]) =>
      <label key={k} className="pk-check"><input type="checkbox" checked={form[k]}
        onChange={e => update({[k]:e.target.checked})}/>{label}</label>)}
    <p className="text-xs text-slate-500">初始筹码仅对新入座玩家生效，盲注从下一手起生效。</p>
    {base !== version && !saved ? <button className="pk-btn w-full" onClick={() => { update(config); setBase(version); }}>牌桌已更新，重新载入设置</button> :
      <button className="pk-btn pk-primary w-full" disabled={saved} onClick={async () => {
        if (await submit('config',{...form,initial:+form.initial,smallBlind:+form.smallBlind,bigBlind:+form.bigBlind},base)) {
          setBase(base+1);
          setSaved(true);
        }
      }}>{saved ? '设置已保存' : '保存房间设置'}</button>}
  </div>;
}

function ManagePlayer({ p, allow, submit, online, owner, self }) {
  const [amount,setAmount] = useState('500');
  const send = (type,data) => submit(type,{playerId:p.playerId,...data});
  const waiting = p.status === 'waiting';
  const resume = p.status === 'away' || p.leaveAfterHand;
  const canOnlineRevive = online && !waiting && allow && !p.inHand && p.stack === 0 && (owner || self === p.name);
  const nextGen = generationLabel((p.reviveCount || 0) + 1);
  return <details className="pk-card">
    <summary className="cursor-pointer py-1.5 font-semibold flex items-center gap-1.5 flex-wrap">
      <span>{p.name}</span>
      <GenBadge count={p.reviveCount} size="xs" />
      <span className="text-slate-600 font-normal">
        · {waiting ? '候场' : '剩余 ' + p.stack}
        {p.leaveAfterHand ? ' · 本手后离场' : p.status === 'away' ? ' · 暂离' : ''}
      </span>
    </summary>
    {!online && !waiting && allow && <div className="flex gap-2 mt-2">
      <input className="flex-1 w-0" aria-label="补充筹码数量" inputMode="numeric" value={amount}
        onChange={e => { if (/^\d*$/.test(e.target.value)) setAmount(e.target.value); }}/>
      <button className="pk-btn pk-primary" disabled={+amount <= 0} onClick={() => send('rebuy',{amount:+amount})}>补充筹码</button>
    </div>}
    {canOnlineRevive && <button className="pk-btn w-full mt-2 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 !text-amber-950 font-black"
      onClick={() => send('rebuy',{amount:500})}>
      <Sparkles size={15}/>复活补充 500（成为{nextGen}）
    </button>}
    {online && !waiting && allow && (owner || self === p.name) && p.stack > 0 && (
      <p className="text-xs text-slate-500 mt-1.5">仅筹码归零出局后可复活补充 500（复活后获得二世/三世金标）</p>
    )}
    {online && p.inHand && allow && (owner || self === p.name) && p.stack === 0 && <p className="text-xs text-slate-600 mt-1.5">本手结束后若出局可复活补充 500</p>}
    {online && p.isBot && owner && !p.leaveAfterHand && <button className="pk-btn pk-red w-full mt-2"
      onClick={() => send('removeBot')}>{p.inHand ? '本手后移出 AI' : '移出 AI'}</button>}
    {(!online || (!p.isBot && self === p.name)) && <div className="flex gap-2 mt-2">
      {!waiting && <button className="pk-btn flex-1" onClick={() => send(resume ? 'resume' : 'away')}>
        {resume ? '恢复上桌' : p.inHand ? '下手暂离' : '暂离'}</button>}
      {!p.leaveAfterHand && <button className="pk-btn pk-red flex-1" onClick={() => {
        const msg = online
          ? (p.inHand
            ? `确定将 ${p.name} 立即弃牌（如可行动）并在本手结算后退桌封存？`
            : `确定将 ${p.name} 主动退桌并封存剩余筹码？`)
          : ('确定将 ' + p.name + (p.inHand ? ' 在本手结算后离场封存？' : ' 离场封存？'));
        if (window.confirm(msg)) send('leave');
      }}>{online ? '主动退桌' : '离场封存'}</button>}
    </div>}
  </details>;
}

function Scores({ rows }) {
  return <div className="text-xs">
    <div className="pk-row text-slate-500 py-2"><span>玩家 / 初始</span><span>累计补码</span><span>剩余筹码</span><span>净变化</span></div>
    {rows.map(p => <div key={p.playerId} className="pk-row border-t border-slate-100 py-2">
      <span className="inline-flex items-center gap-1 flex-wrap">
        <span>{p.name}</span>
        <GenBadge count={p.reviveCount} size="xs" />
        <span className="text-slate-500">/ {p.initial}</span>
      </span><span>{p.totalRebuy}</span><b>{p.chips}</b>
      <b className={p.net > 0 ? 'text-emerald-700' : 'text-slate-700'}>{p.net > 0 ? '+' : ''}{p.net}</b>
    </div>)}
  </div>;
}

function Records({ room, log }) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let current = true;
    pokerApi(`rooms/${encodeURIComponent(room.roomId)}/history`).then(result => { if (current) setData(result); })
      .catch(err => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [room.roomId, room.version]);
  const date = ms => new Date(ms).toLocaleString('zh-CN',{hour12:false});
  if (!log) return <>
    <h3 className="font-bold">本场净变化</h3>
    <Scores rows={room.standings.map((p,i) => room.state.players[i].status === 'left' ? {...p,name:p.name+'（已离场）'} : p)}/>
    <p className="text-xs text-slate-500">本场净变化 = 剩余筹码 − 初始筹码 − 累计补码。本手未分配的底池暂不计入剩余筹码。</p>
    <h3 className="font-bold mt-4">已归档场次</h3>
    {error || (!data ? '载入中…' : !data.sessions.length ? '暂无归档' : data.sessions.map(s =>
      <details key={s.sessionId} className="pk-card">
        <summary className="cursor-pointer">{date(s.endedAt)} · {s.hands} 手 · {s.players.length} 人</summary>
        <Scores rows={s.players}/>
      </details>))}
  </>;
  return <>
    {error && <p role="alert">{error}</p>}
    {!data ? '载入中…' : !data.actions.length ? '暂无操作记录' : data.actions.map(a =>
      <div key={a.version} className="border-b border-slate-100 pb-2">
        <div className="text-xs text-slate-500">#{a.version} · {date(a.createdAt)} · {a.actor}</div>
        <div className={a.undone ? 'line-through text-slate-500' : ''}>{a.message}</div>
      </div>)}
    {!!data?.actions.length && data.actions.at(-1).version > 1 && <button className="pk-btn w-full" onClick={async () => {
      try {
        const next = await pokerApi(`rooms/${encodeURIComponent(room.roomId)}/history?before=` + data.actions.at(-1).version);
        setData(old => old === data ? {...old,actions:[...old.actions,...next.actions]} : old);
      } catch (err) { setError(err.message); }
    }}>加载更早记录</button>}
  </>;
}

export default function RoomSettingsModal({ initialTab, room, members, self, submit, busy, onClose, logout, leaveRoomView, ...props }) {
  const [tab,setTab] = useState(initialTab);
  const { state, conservationCheck, version } = room;
  const seated = state.players.filter(p => p.status !== 'left');
  const online = room.mode === 'online';
  const owner = room.creatorName === self;
  const tabs = online ? (owner ? ['添加 AI'] : []) : ['加人'];
  return <Dialog title="筹码台管理" onClose={onClose} {...props}>
    <fieldset disabled={busy} className="min-w-0 p-4 space-y-3">
      <nav className="flex gap-1 flex-wrap text-xs">
        {[...tabs,'玩家','设置','战绩','操作记录'].map(n => <button key={n}
          className={'pk-btn grow !px-2 ' + (tab === n ? 'pk-dark' : '')} onClick={() => setTab(n)}>{n}</button>)}
      </nav>
      {!online && tab === '加人' && <AddPlayer {...{members,state,submit,self}}/>}
      {online && owner && tab === '添加 AI' && <AddBot {...{state,submit}} count={seated.length}/>}
      {tab === '玩家' && (seated.length ? seated.map(p =>
        <ManagePlayer key={p.playerId} p={p} allow={state.config.allowRebuy}
          {...{submit,online,owner,self}}/>) : '请先添加玩家')}
      {tab === '设置' && <>
        {online && (!owner || state.street)
          ? <p className="text-sm">盲注 {state.config.smallBlind}/{state.config.bigBlind} · 初始 {state.config.initial} · {state.config.allowRebuy ? '允许补码' : '停用补码'}。房主可在两手之间修改设置。</p>
          : <Config config={state.config} submit={submit} version={version} online={online}/>}
        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3">
          <button className="pk-btn" onClick={() => { onClose(); leaveRoomView?.(); }}>返回房间列表</button>
          <button className="pk-btn" onClick={logout}><LogOut size={15}/>退出登录</button>
          {(!online || owner) && <>
          <button className="pk-btn" disabled={!state.players.length} onClick={async () => {
            const tip = state.street ? '当前手牌尚未结算，所有投入将原路退回。' : '';
            if (window.confirm(tip + '确定归档本场战绩并在本房间重开新场？') && await submit('archive')) onClose();
          }}>归档并重开本房</button>
          <button className="pk-btn pk-red" onClick={async () => {
            const tip = state.street ? '当前手牌尚未结算，所有投入将原路退回。' : '';
            if (window.confirm(tip + '确定关闭并归档此房间，返回房间列表？') && await submit('closeRoom')) onClose();
          }}>关闭此房间</button>
          </>}
        </div>
      </>}
      {(tab === '战绩' || tab === '操作记录') && <Records room={room} log={tab === '操作记录'}/>}
      <div className="flex items-center justify-center gap-1 text-xs text-emerald-800">
        <CheckCircle2 size={14}/>筹码守恒核对通过 · {conservationCheck.accounted} / {conservationCheck.total}
      </div>
    </fieldset>
  </Dialog>;
}
