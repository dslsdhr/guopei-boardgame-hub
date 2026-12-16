import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Coins, Lock, Settings2, Spade, Trophy, Undo2, UserPlus } from 'lucide-react';
import usePokerRoom from './usePokerRoom';
import ActionPanel from './ActionPanel';
import SettlementModal from './SettlementModal';
import RoomSettingsModal from './RoomSettingsModal';
import { Dialog, ErrorMessage, Notice } from './Controls';
import './poker.css';

function Login({ api, defaultName, onClose }) {
  const [displayName,setName] = useState(defaultName);
  const [password,setPassword] = useState('');
  const { session,login,error,busy,status,refresh } = api;
  return <Dialog title="德州筹码台" onClose={onClose} error={error} clear={() => api.setError('')}>
    <div className="p-5 space-y-4">
      {!session || session.authenticated ? <div className="text-center">
        {error ? <button className="pk-btn" onClick={session ? refresh : status}>重新连接</button> : '正在连接筹码台…'}
      </div> : !session.enabled ? <p>社长已暂停使用筹码台。</p> :
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); login({displayName,password}); }}>
          <label className="pk-label">玩家名或设备名
            <input required autoComplete="username" maxLength={32} value={displayName} placeholder="用于标明实际操作人"
              onChange={e => setName(e.target.value)}/>
          </label>
          <label className="pk-label">工具密码
            <input required autoComplete="current-password" type="password" maxLength={128} value={password}
              placeholder="请输入筹码台密码" onChange={e => setPassword(e.target.value)}/>
          </label>
          <button className="pk-btn pk-primary w-full" disabled={busy || !displayName.trim() || !password}>
            <Lock size={16}/>{busy ? '验证中…' : '解锁筹码台'}
          </button>
        </form>}
      <Notice/>
    </div>
  </Dialog>;
}

function playerLabel(p, playing) {
  if (p.status === 'waiting') return '候场';
  if (p.folded) return '已弃牌';
  if (p.allIn) return '全下';
  if (p.leaveAfterHand) return '本手后离场';
  if (p.status === 'away') return p.inHand ? '下手暂离' : '暂离';
  if (!p.stack) return '无筹码';
  if (playing && !p.inHand) return '下手上桌';
  return '';
}

function Table({ api, members, onClose }) {
  const { room,submit,session,busy,online,error,setError,logout } = api;
  const { state,version,recentActions,canUndo,computedPots } = room;
  const { players,street,hand,config } = state;
  const self = session.sessionDisplayName;
  const [override,setOverride] = useState(null);
  const [modal,setModal] = useState('');
  const closeModal = () => { setModal(''); setError(''); };
  const open = tab => { setError(''); setModal(tab); };
  const seated = players.filter(p => p.status !== 'left');
  const live = seated.filter(p => p.inHand && !p.folded);
  const ready = seated.filter(p => p.status === 'waiting' || (p.status === 'active' && p.stack));
  const choice = override?.hand === hand ? seated.find(p => p.playerId === override.id) : null;
  const player = choice || seated.find(p => p.name === self) || live.find(p => !p.allIn) || seated[0];
  const choose = id => setOverride({hand,id});
  const tiers = live.filter(p => p.allIn && p.streetBet).sort((a,b) => a.streetBet - b.streetBet);
  const total = players.reduce((n,p) => n+p.handBet,0);
  const highest = players.reduce((n,p) => Math.max(n,p.streetBet),0);
  const only = live.length === 1;
  const showdown = street === '摊牌结算';
  const last = recentActions[0];
  const modalProps = { room,submit,busy,onClose:closeModal,error,clear:() => setError('') };

  return <Dialog full title="德州筹码台" onClose={onClose}>
    <div className="mx-auto min-h-full max-w-5xl flex flex-col">
      <header className="flex items-center justify-between gap-2 px-2 py-1 sm:px-4">
        <button className="pk-icon" aria-label="返回大厅" onClick={onClose}><ArrowLeft size={20}/></button>
        <h1 className="font-bold flex items-center gap-1 shrink-0"><Spade size={17} fill="currentColor"/>德州筹码台</h1>
        <span className="ml-auto truncate text-xs text-slate-600">{self}</span>
        <span className={'flex items-center gap-1 shrink-0 text-xs ' + (online ? 'text-emerald-800' : 'text-amber-800')}>
          <i className="size-1.5 rounded-full bg-current"/>{online ? '同步中' : '重连中'}
        </span>
        <button className="pk-icon" aria-label="更多设置" onClick={() => open('设置')}><Settings2 size={20}/></button>
      </header>
      <div className="mx-3 sm:mx-5 rounded-2xl bg-[#103f35] text-white px-4 py-3 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center text-xs gap-1 text-emerald-100"><Coins size={14}/>底池 · 虚拟筹码</div>
            <div className="text-3xl font-bold tracking-tight">{total}</div>
          </div>
          <div className="text-right">
            <div className="font-semibold text-amber-100">{street ? '第 ' + hand + ' 手 · ' + street : '等待开手'}</div>
            <div className="text-xs mt-1 text-emerald-100">{street ? '本轮最高 ' + highest : '初始筹码 ' + config.initial}
              <span className="mx-2 opacity-60">/</span>盲注 {config.smallBlind} / {config.bigBlind}</div>
          </div>
        </div>
        {tiers.length > 0 && <div className="text-xs mt-2 text-amber-100 border-t border-white/20 pt-2 flex flex-wrap items-center justify-between gap-2">
          <span>本轮全下：{tiers.map(p => p.name + ' ' + p.streetBet).join(' · ')}</span>
          {computedPots?.pots?.length > 1 && <span className="text-emerald-200 font-semibold">
            {computedPots.pots.map((pot, i) => (i ? '边池' + i : '主池') + ' ' + pot.amount).join(' · ')}
          </span>}
        </div>}
      </div>
      <div className="flex-1 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-start md:gap-4 px-3 sm:px-5 mt-3">
        <section className="min-w-0 space-y-2 pb-3">
          <div className="pk-card !p-1.5">
            <div className="pk-row text-xs text-slate-500 px-2 py-1.5">
              <button onClick={() => open('玩家')}>玩家 · {seated.length}</button><span>本轮</span><span>本手</span><span>剩余筹码</span>
            </div>
            {!seated.length && <div className="text-center py-8 px-2">
              <Spade className="mx-auto text-emerald-700 mb-3" size={30}/>
              <h2 className="font-bold text-base">添加玩家，开始第一手</h2>
              <p className="text-slate-500 text-xs mt-2 mb-4">按顺时针座次添加，至少两人即可开手。</p>
              <button className="pk-btn pk-primary" onClick={() => open('加人')}><UserPlus size={16}/>添加玩家</button>
            </div>}
            {seated.map(p => {
              const id = p.playerId;
              const selected = player?.playerId === id;
              const label = playerLabel(p,street);
              return <button key={id} onClick={() => choose(id)} aria-pressed={selected}
                className={'pk-row w-full rounded-xl px-2 py-1.5 min-h-12 ' + (selected ? 'bg-emerald-50 text-emerald-950' : 'hover:bg-slate-50')}>
                <span className="min-w-0">
                  <span className="flex items-center gap-1">
                    {selected && <Check className="text-emerald-700 shrink-0" size={14}/>}
                    <strong className="truncate">{p.name}</strong>
                  </span>
                  <span className="flex gap-1 flex-wrap text-[11px] leading-4 mt-0.5 empty:hidden">
                    {street && [['D',state.dealerId],['SB',state.sbId],['BB',state.bbId]].map(([role,pid]) => id === pid &&
                      <b key={role} className="bg-slate-800 text-white px-1 rounded">{role}</b>)}
                    {label && <span className="text-amber-800">{label}</span>}
                  </span>
                </span>
                <span>{p.streetBet}</span><span className="text-slate-600">{p.handBet}</span>
                <b className="text-base">{p.status === 'waiting' ? '—' : p.stack}</b>
              </button>;
            })}
          </div>
          <div className="flex gap-2 items-center text-xs">
            <button className="flex-1 min-w-0 text-left text-slate-600 py-2" onClick={() => open('操作记录')}>
              {last ? <><b>{last.actor}</b> · {last.message}</> : '暂无操作记录'}
            </button>
            <button className="pk-btn !bg-white" disabled={busy || !canUndo} onClick={() => submit('undo')}>
              <Undo2 size={15}/>撤销
            </button>
          </div>
        </section>
        <section className="pk-footer min-w-0 space-y-2 bg-white rounded-t-2xl px-3 pt-2 shadow-[0_-4px_18px_#0f33280a] md:rounded-2xl md:sticky md:top-3">
          {!modal && <ErrorMessage error={error} clear={() => setError('')}/>}
          {street && !only && !showdown && <div className="pk-scroll">
            {seated.map(p => <button key={p.playerId} className={'pk-btn text-xs max-w-40 ' +
              (player?.playerId === p.playerId ? 'pk-selected' : '')} onClick={() => choose(p.playerId)}>
              <span className="truncate">{p.name}{p.name === self ? '（我）' : ''}</span>
            </button>)}
          </div>}
          {street && !only && !showdown && (player?.inHand && !player.allIn && !player.folded ?
            <ActionPanel key={player.playerId + ':' + version} {...{player,highest,tiers,submit,busy}}/> :
            <p className="text-sm py-2 text-slate-600">{player?.name} · {player && playerLabel(player,true)}，可切换其他玩家代记。</p>)}
          {!street && <div className="flex justify-between items-center text-xs text-slate-600">
            <span>{ready.length} 人可开手 · {config.autoBlind ? '自动扣盲' : '手动扣盲'}</span>
            <button className="pk-btn !bg-white" onClick={() => open('玩家')}>玩家管理</button>
          </div>}
          {only && <p className="text-emerald-900 font-bold pt-2">仅剩 {live[0].name} 未弃牌</p>}
          <nav className="flex gap-2 border-t border-slate-100 pt-2">
            <button className="pk-btn" onClick={() => open('加人')}><UserPlus size={16}/>加人</button>
            {!street ? <button className="pk-btn pk-primary flex-1" disabled={busy || ready.length < 2}
              onClick={() => submit('start')}>开始第 {hand+1} 手<ArrowRight size={16}/></button> :
              <>
                {!showdown && !only && <button className="pk-btn flex-1" disabled={busy} onClick={() => submit('next')}>
                  下一街<ArrowRight size={14}/></button>}
                <button className="pk-btn pk-primary flex-1" disabled={busy}
                  onClick={() => only ? submit('settle') : open('结算')}>
                  <Trophy size={15}/>{only ? '一键收池' : '结算'}
                </button>
              </>}
          </nav>
        </section>
      </div>
    </div>
    {modal === '结算' && street && <SettlementModal key={version} {...modalProps}/>}
    {modal && modal !== '结算' && <RoomSettingsModal initialTab={modal} {...{members,self,logout}} {...modalProps}/>}
  </Dialog>;
}

export default function PokerRoom({ members, defaultName, onClose }) {
  const api = usePokerRoom();
  return api.room && api.session?.authenticated ?
    <Table key={api.room.state.sessionId} {...{api,members,onClose}}/> :
    <Login {...{api,defaultName,onClose}}/>;
}
