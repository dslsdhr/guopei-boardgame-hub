import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Coins,
  DoorOpen,
  Hash,
  Lock,
  LogOut,
  Plus,
  Settings2,
  Spade,
  Trophy,
  Undo2,
  UserPlus,
  Users,
  Wand2
} from 'lucide-react';
import usePokerRoom from './usePokerRoom';
import ActionPanel from './ActionPanel';
import OnlinePokerTable from './OnlinePokerTable';
import SettlementModal from './SettlementModal';
import RoomSettingsModal from './RoomSettingsModal';
import { Dialog, ErrorMessage, Notice } from './Controls';
import { GenBadge } from './genBadge';
import './poker.css';

function Login({ api, currentUser, onClose }) {
  const [password, setPassword] = useState('');
  const { session, login, error, busy, status } = api;
  return (
    <Dialog title="妙妙工具" onClose={onClose} error={error} clear={() => api.setError('')}>
      <div className="p-5 space-y-4">
        {!session ? (
          <div className="text-center py-4 text-slate-500">
            {error ? <button className="pk-btn" onClick={status}>重新连接</button> : '正在连接妙妙工具…'}
          </div>
        ) : !session.enabled ? (
          <p className="text-center py-3 text-slate-600">社长已暂停使用妙妙工具。</p>
        ) : (
          <form
            className="space-y-4"
            onSubmit={e => {
              e.preventDefault();
              login({ password });
            }}
          >
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200/80 px-3.5 py-2.5 text-xs">
              <span className="text-emerald-800 font-semibold">主站身份已同步</span>
              <strong className="text-emerald-950">
                {currentUser.class_name ? `${currentUser.class_name} · ` : ''}{currentUser.name}
              </strong>
            </div>
            <label className="pk-label">
              访问口令
              <input
                required
                autoFocus
                autoComplete="current-password"
                type="password"
                maxLength={128}
                value={password}
                placeholder="请输入工具口令"
                onChange={e => setPassword(e.target.value)}
              />
            </label>
            <button className="pk-btn pk-primary w-full" disabled={busy || !password}>
              <Lock size={16} />
              {busy ? '验证中…' : '解锁进入'}
            </button>
          </form>
        )}
        <p className="text-center text-xs leading-5 text-slate-500">社团内部小工具 · 仅限内部娱乐使用</p>
      </div>
    </Dialog>
  );
}

function CreateRoomModal({ defaultRoomName, selfName, busy, error, clear, onCreate, onClose }) {
  const [mode, setMode] = useState('online');
  const [name, setName] = useState(defaultRoomName);
  const [initial, setInitial] = useState('500');
  const [smallBlind, setSmallBlind] = useState('5');
  const [bigBlind, setBigBlind] = useState('10');
  const [autoBlind, setAutoBlind] = useState(true);
  const [allowRebuy, setAllowRebuy] = useState(true);
  const [autoJoin, setAutoJoin] = useState(true);

  return (
    <Dialog title="创建德州房间" onClose={onClose} error={error} clear={clear}>
      <form
        className="p-4 space-y-3.5"
        onSubmit={async e => {
          e.preventDefault();
          const ok = await onCreate({
            mode,
            name: name.trim(),
            initial: Number(initial) || 500,
            smallBlind: Number(smallBlind) || 5,
            bigBlind: Number(bigBlind) || 10,
            autoBlind: mode === 'online' || autoBlind,
            allowRebuy,
            autoJoin
          });
          if (ok) onClose();
        }}
      >
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="房间模式">
          {[['online','线上发牌局','直接开玩'],['chips','线下筹码台','实牌记账']].map(([id,title,desc]) => (
            <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)}
              className={'pk-btn flex-col !gap-0 py-2 ' + (mode === id ? 'pk-selected' : '')}>
              <span className="flex items-center gap-1">{id === 'online' ? <Spade size={15}/> : <Coins size={15}/>}{title}</span>
              <span className="text-xs font-normal">{desc}</span>
            </button>
          ))}
        </div>
        <label className="pk-label">
          房间名称
          <input
            required
            maxLength={32}
            value={name}
            placeholder="例如：德州 1 号桌"
            onChange={e => setName(e.target.value)}
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          <label className="pk-label">
            初始筹码
            <input
              inputMode="numeric"
              value={initial}
              onChange={e => { if (/^\d*$/.test(e.target.value)) setInitial(e.target.value); }}
            />
          </label>
          <label className="pk-label">
            小盲
            <input
              inputMode="numeric"
              value={smallBlind}
              onChange={e => { if (/^\d*$/.test(e.target.value)) setSmallBlind(e.target.value); }}
            />
          </label>
          <label className="pk-label">
            大盲
            <input
              inputMode="numeric"
              value={bigBlind}
              onChange={e => { if (/^\d*$/.test(e.target.value)) setBigBlind(e.target.value); }}
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[[2, 5], [5, 10], [10, 20]].map(([sb, bb]) => (
            <button
              key={sb}
              type="button"
              className={'pk-btn text-xs ' + (+smallBlind === sb && +bigBlind === bb ? 'pk-selected' : '')}
              onClick={() => { setSmallBlind(String(sb)); setBigBlind(String(bb)); }}
            >
              盲注 {sb} / {bb}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <label className="pk-check text-xs">
            <input type="checkbox" checked={autoJoin} onChange={e => setAutoJoin(e.target.checked)} />
            创建后自动把「{selfName}」加入 1 号座位（+{Number(initial) || 500}）
          </label>
          {mode === 'chips' && <label className="pk-check text-xs">
            <input type="checkbox" checked={autoBlind} onChange={e => setAutoBlind(e.target.checked)} />
            开手自动扣盲注
          </label>}
          <label className="pk-check text-xs">
            <input type="checkbox" checked={allowRebuy} onChange={e => setAllowRebuy(e.target.checked)} />
            {mode === 'online' ? '允许出局清零后复活补 500（获二世/三世金标，AI 自动复活）' : '允许随时免费补码'}
          </label>
        </div>

        <button className="pk-btn pk-primary w-full" disabled={busy || !name.trim()}>
          <Plus size={16} />
          {busy ? '创建中…' : '创建并进入房间'}
        </button>
      </form>
    </Dialog>
  );
}

function RoomLobby({ api, currentUser, onClose }) {
  const { lobby, online, busy, error, setError, enterRoom, createRoomAction, joinByCode, logout } = api;
  const [showCreate, setShowCreate] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const rooms = lobby.rooms || [];
  const sessions = lobby.sessions || [];
  const fmtDate = ms => new Date(ms).toLocaleString('zh-CN', { hour12: false });

  return (
    <Dialog full title="妙妙工具 · 房间列表" onClose={onClose}>
      <div className="mx-auto min-h-full max-w-3xl flex flex-col">
        <header className="flex items-center justify-between gap-2 px-2 py-1 sm:px-4">
          <button className="pk-icon" aria-label="返回主大厅" onClick={onClose}>
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-bold flex items-center gap-1.5 shrink-0">
            <Wand2 size={17} className="text-amber-600" />
            妙妙工具
          </h1>
          <span className="ml-auto truncate text-xs text-slate-600">{currentUser.name}</span>
          <span className={'flex items-center gap-1 shrink-0 text-xs ' + (online ? 'text-emerald-800' : 'text-amber-800')}>
            <i className="size-1.5 rounded-full bg-current" />
            {online ? '已同步' : '重连中'}
          </span>
          <button className="pk-icon" aria-label="退出工具密码登录" title="退出密码登录" onClick={logout}>
            <LogOut size={18} />
          </button>
        </header>

        <div className="px-3 sm:px-5 pb-8 space-y-4 flex-1">
          {!showCreate && <ErrorMessage error={error} clear={() => setError('')} />}

          {/* Hero Create & Join-By-Code Bar */}
          <div className="rounded-2xl bg-[#103f35] text-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs text-emerald-200 font-semibold">线上发牌 · 线下筹码</div>
                <div className="text-lg font-bold mt-0.5">创建新房间，或直接加入朋友的桌</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => { setError(''); setShowCreate(true); }}
                className="pk-btn !bg-emerald-400 !text-slate-950 font-extrabold px-4"
              >
                <Plus size={17} />
                创建房间
              </button>
            </div>

            <form
              className="flex gap-2 pt-2 border-t border-white/15"
              onSubmit={async e => {
                e.preventDefault();
                if (codeInput.trim()) await joinByCode(codeInput.trim());
              }}
            >
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={codeInput}
                  onChange={e => setCodeInput(e.target.value.replace(/\s+/g, ''))}
                  placeholder="输入 4 位房间号快速加入"
                  className="w-full !bg-white/95 !text-slate-900 !border-0 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !codeInput.trim()}
                className="pk-btn !bg-amber-300 !text-slate-950 font-bold px-4 shrink-0"
              >
                <DoorOpen size={16} />
                加入房间
              </button>
            </form>
          </div>

          {/* Active Rooms List */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold text-slate-600">
                进行中的房间（{rooms.length}）
              </h2>
              <span className="text-[11px] text-slate-400">多设备实时同步</span>
            </div>

            {rooms.length === 0 ? (
              <div className="pk-card text-center py-10 space-y-3">
                <Spade className="mx-auto text-emerald-700" size={32} />
                <div className="font-bold text-slate-900">还没有开启中的德州房间</div>
                <p className="text-xs text-slate-500">
                  点下方按钮建一个房间，默认初始筹码 500、盲注 5/10，其他人解锁后即可直接点进房间。
                </p>
                <button
                  type="button"
                  onClick={() => { setError(''); setShowCreate(true); }}
                  className="pk-btn pk-primary"
                >
                  <Plus size={16} />
                  创建第一个房间
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {rooms.map(r => (
                  <div key={r.roomId} className="pk-card flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-base text-slate-900 truncate">{r.name}</div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 flex-wrap">
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                              <Hash size={11} />
                              {r.code}
                            </span>
                            <span>盲注 {r.config.smallBlind}/{r.config.bigBlind}</span>
                            <span>· 初始 {r.config.initial}</span>
                            <b className={'rounded px-1.5 py-0.5 ' + (r.mode === 'online' ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-700')}>
                              {r.mode === 'online' ? '线上发牌' : '线下筹码'}
                            </b>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                            r.street ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {r.street ? `第${r.hand}手 · ${r.street}` : '等待开手'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Users size={13} className="text-emerald-700" />
                          {r.mode === 'online' ? `${r.humanCount} 真人 + ${r.botCount} AI` : `${r.playerCount} 人在桌`}
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-900">
                          <Coins size={13} />
                          底池 {r.pot}
                        </span>
                      </div>

                      {r.playerNames.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.playerNames.map(n => (
                            <span
                              key={n}
                              className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                                n === currentUser.name
                                  ? 'bg-emerald-100 text-emerald-900 font-bold'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {n}{n === currentUser.name ? '（我）' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => enterRoom(r.roomId)}
                      className="pk-btn pk-primary w-full"
                    >
                      进入房间
                      <ArrowRight size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Archived Sessions */}
          {sessions.length > 0 && (
            <section className="space-y-2 pt-2">
              <h2 className="text-xs font-bold text-slate-500 px-1">历史已归档场次（{sessions.length}）</h2>
              {sessions.slice(0, 8).map(s => (
                <details key={s.sessionId} className="pk-card text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-700">
                    {s.roomName ? `${s.roomName} · ` : ''}{fmtDate(s.endedAt)} · {s.hands} 手 · {s.players.length} 人
                  </summary>
                  <div className="mt-2 border-t border-slate-100 pt-2 space-y-1">
                    {s.players.map(p => (
                      <div key={p.playerId} className="flex justify-between items-center gap-2">
                        <span className="inline-flex items-center gap-1 flex-wrap">
                          <span>{p.name}</span>
                          <GenBadge count={p.reviveCount} size="xs" />
                          <span>（初始 {p.initial} / 补码 {p.totalRebuy}）</span>
                        </span>
                        <b className={p.net > 0 ? 'text-emerald-700' : 'text-slate-700'}>
                          剩 {p.chips}（{p.net > 0 ? '+' : ''}{p.net}）
                        </b>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </section>
          )}

          <Notice />
        </div>
      </div>

      {showCreate && (
        <CreateRoomModal
          defaultRoomName={`德州 ${rooms.length + 1} 号桌`}
          selfName={currentUser.name}
          busy={busy}
          error={error}
          clear={() => setError('')}
          onCreate={createRoomAction}
          onClose={() => setShowCreate(false)}
        />
      )}
    </Dialog>
  );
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

function Table({ api, members, currentUser, onClose }) {
  const { room, submit, busy, online, error, setError, logout, leaveRoomView } = api;
  const { state, version, recentActions, canUndo, computedPots, roomName, code } = room;
  const { players, street, hand, config } = state;
  const self = currentUser.name;
  const [override, setOverride] = useState(null);
  const [modal, setModal] = useState('');
  const closeModal = () => { setModal(''); setError(''); };
  const open = tab => { setError(''); setModal(tab); };
  const seated = players.filter(p => p.status !== 'left');
  const selfSeated = seated.some(p => p.name === self);
  const live = seated.filter(p => p.inHand && !p.folded);
  const ready = seated.filter(p => p.status === 'waiting' || (p.status === 'active' && p.stack));
  const choice = override?.hand === hand ? seated.find(p => p.playerId === override.id) : null;
  const player = choice || seated.find(p => p.name === self) || live.find(p => !p.allIn) || seated[0];
  const choose = id => setOverride({ hand, id });
  const tiers = live.filter(p => p.allIn && p.streetBet).sort((a, b) => a.streetBet - b.streetBet);
  const total = players.reduce((n, p) => n + p.handBet, 0);
  const highest = players.reduce((n, p) => Math.max(n, p.streetBet), 0);
  const only = live.length === 1;
  const showdown = street === '摊牌结算';
  const last = recentActions[0];
  const modalProps = { room, submit, busy, onClose: closeModal, error, clear: () => setError('') };

  return (
    <Dialog full title={roomName || '德州筹码台'} onClose={onClose}>
      <div className="mx-auto min-h-full max-w-5xl flex flex-col">
        <header className="flex items-center justify-between gap-1.5 px-2 py-1 sm:px-4">
          <button
            className="pk-btn !bg-transparent !px-2 text-xs text-slate-700 shrink-0"
            aria-label="返回房间列表"
            onClick={leaveRoomView}
          >
            <ArrowLeft size={18} />
            <span className="hidden xs:inline">房间</span>
          </button>
          <div className="min-w-0 flex items-center gap-1.5">
            <h1 className="font-bold flex items-center gap-1 truncate text-sm sm:text-base">
              <Spade size={16} fill="currentColor" className="shrink-0" />
              <span className="truncate">{roomName}</span>
            </h1>
            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[11px] font-bold shrink-0">
              #{code}
            </span>
          </div>
          <span className="ml-auto truncate text-xs text-slate-600 hidden sm:inline">{self}</span>
          <span className={'flex items-center gap-1 shrink-0 text-xs ' + (online ? 'text-emerald-800' : 'text-amber-800')}>
            <i className="size-1.5 rounded-full bg-current" />
            {online ? '同步中' : '重连中'}
          </span>
          <button className="pk-icon" aria-label="更多设置" onClick={() => open('设置')}>
            <Settings2 size={20} />
          </button>
        </header>

        <div className="mx-3 sm:mx-5 rounded-2xl bg-[#103f35] text-white px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center text-xs gap-1 text-emerald-100">
                <Coins size={14} />
                底池 · 虚拟筹码
              </div>
              <div className="text-3xl font-bold tracking-tight">{total}</div>
            </div>
            <div className="text-right">
              <div className="font-semibold text-amber-100">
                {street ? '第 ' + hand + ' 手 · ' + street : '等待开手'}
              </div>
              <div className="text-xs mt-1 text-emerald-100">
                {street ? '本轮最高 ' + highest : '初始筹码 ' + config.initial}
                <span className="mx-2 opacity-60">/</span>
                盲注 {config.smallBlind} / {config.bigBlind}
              </div>
            </div>
          </div>
          {tiers.length > 0 && (
            <div className="text-xs mt-2 text-amber-100 border-t border-white/20 pt-2 flex flex-wrap items-center justify-between gap-2">
              <span>本轮全下：{tiers.map(p => p.name + ' ' + p.streetBet).join(' · ')}</span>
              {computedPots?.pots?.length > 1 && (
                <span className="text-emerald-200 font-semibold">
                  {computedPots.pots.map((pot, i) => (i ? '边池' + i : '主池') + ' ' + pot.amount).join(' · ')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* One-tap self-join strip when entering a friend's room */}
        {!selfSeated && (
          <div className="mx-3 sm:mx-5 mt-2.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-950 font-semibold truncate">
              您（{self}）尚未入座本房间
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => submit('add', { name: self, immediate: false })}
              className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white font-bold shrink-0 cursor-pointer"
            >
              {street ? '加入候场（下一手上桌）' : `一键入座 (+${config.initial})`}
            </button>
          </div>
        )}

        <div className="flex-1 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-start md:gap-4 px-3 sm:px-5 mt-3">
          <section className="min-w-0 space-y-2 pb-3">
            <div className="pk-card !p-1.5">
              <div className="pk-row text-xs text-slate-500 px-2 py-1.5">
                <button onClick={() => open('玩家')}>玩家 · {seated.length}</button>
                <span>本轮</span>
                <span>本手</span>
                <span>剩余筹码</span>
              </div>
              {!seated.length && (
                <div className="text-center py-8 px-2">
                  <Spade className="mx-auto text-emerald-700 mb-3" size={30} />
                  <h2 className="font-bold text-base">添加玩家，开始第一手</h2>
                  <p className="text-slate-500 text-xs mt-2 mb-4">按顺时针座次添加，至少两人即可开手。</p>
                  <button className="pk-btn pk-primary" onClick={() => open('加人')}>
                    <UserPlus size={16} />
                    添加玩家
                  </button>
                </div>
              )}
              {seated.map(p => {
                const id = p.playerId;
                const selected = player?.playerId === id;
                const label = playerLabel(p, street);
                return (
                  <button
                    key={id}
                    onClick={() => choose(id)}
                    aria-pressed={selected}
                    className={'pk-row w-full rounded-xl px-2 py-1.5 min-h-12 ' + (selected ? 'bg-emerald-50 text-emerald-950' : 'hover:bg-slate-50')}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1">
                        {selected && <Check className="text-emerald-700 shrink-0" size={14} />}
                        <strong className="truncate">{p.name}</strong>
                      </span>
                      <span className="flex gap-1 flex-wrap text-[11px] leading-4 mt-0.5 empty:hidden">
                        {street &&
                          [['D', state.dealerId], ['SB', state.sbId], ['BB', state.bbId]].map(
                            ([role, pid]) =>
                              id === pid && (
                                <b key={role} className="bg-slate-800 text-white px-1 rounded">
                                  {role}
                                </b>
                              )
                          )}
                        {label && <span className="text-amber-800">{label}</span>}
                      </span>
                    </span>
                    <span>{p.streetBet}</span>
                    <span className="text-slate-600">{p.handBet}</span>
                    <b className="text-base">{p.status === 'waiting' ? '—' : p.stack}</b>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 items-center text-xs">
              <button className="flex-1 min-w-0 text-left text-slate-600 py-2" onClick={() => open('操作记录')}>
                {last ? <><b>{last.actor}</b> · {last.message}</> : '暂无操作记录'}
              </button>
              <button className="pk-btn !bg-white" disabled={busy || !canUndo} onClick={() => submit('undo')}>
                <Undo2 size={15} />
                撤销
              </button>
            </div>
          </section>

          <section className="pk-footer min-w-0 space-y-2 bg-white rounded-t-2xl px-3 pt-2 shadow-[0_-4px_18px_#0f33280a] md:rounded-2xl md:sticky md:top-3">
            {!modal && <ErrorMessage error={error} clear={() => setError('')} />}
            {street && !only && !showdown && (
              <div className="pk-scroll">
                {seated.map(p => (
                  <button
                    key={p.playerId}
                    className={'pk-btn text-xs max-w-40 ' + (player?.playerId === p.playerId ? 'pk-selected' : '')}
                    onClick={() => choose(p.playerId)}
                  >
                    <span className="truncate">{p.name}{p.name === self ? '（我）' : ''}</span>
                  </button>
                ))}
              </div>
            )}
            {street && !only && !showdown && (
              player?.inHand && !player.allIn && !player.folded ? (
                <ActionPanel key={player.playerId + ':' + version} {...{ player, highest, tiers, submit, busy }} />
              ) : (
                <p className="text-sm py-2 text-slate-600">
                  {player?.name} · {player && playerLabel(player, true)}，可切换其他玩家代记。
                </p>
              )
            )}
            {!street && (
              <div className="flex justify-between items-center text-xs text-slate-600">
                <span>{ready.length} 人可开手 · {config.autoBlind ? '自动扣盲' : '手动扣盲'}</span>
                <button className="pk-btn !bg-white" onClick={() => open('玩家')}>玩家管理</button>
              </div>
            )}
            {only && <p className="text-emerald-900 font-bold pt-2">仅剩 {live[0].name} 未弃牌</p>}
            <nav className="flex gap-2 border-t border-slate-100 pt-2">
              <button className="pk-btn" onClick={() => open('加人')}>
                <UserPlus size={16} />
                加人
              </button>
              {!street ? (
                <button
                  className="pk-btn pk-primary flex-1"
                  disabled={busy || ready.length < 2}
                  onClick={() => submit('start')}
                >
                  开始第 {hand + 1} 手
                  <ArrowRight size={16} />
                </button>
              ) : (
                <>
                  {!showdown && !only && (
                    <button className="pk-btn flex-1" disabled={busy} onClick={() => submit('next')}>
                      下一街
                      <ArrowRight size={14} />
                    </button>
                  )}
                  <button
                    className="pk-btn pk-primary flex-1"
                    disabled={busy}
                    onClick={() => (only ? submit('settle') : open('结算'))}
                  >
                    <Trophy size={15} />
                    {only ? '一键收池' : '结算'}
                  </button>
                </>
              )}
            </nav>
          </section>
        </div>
      </div>

      {modal === '结算' && street && <SettlementModal key={version} {...modalProps} />}
      {modal && modal !== '结算' && (
        <RoomSettingsModal
          initialTab={modal}
          {...{ members, self, logout, leaveRoomView }}
          {...modalProps}
        />
      )}
    </Dialog>
  );
}

export default function PokerRoom(props) {
  return <PokerSession key={props.currentUser.name} {...props}/>;
}

function PokerSession({ members, currentUser, initialRoomId = '', onClose }) {
  const api = usePokerRoom(currentUser.name, initialRoomId);
  if (!api.session?.authenticated) {
    return <Login api={api} currentUser={currentUser} onClose={onClose} />;
  }
  if (!api.roomId) {
    return <RoomLobby api={api} currentUser={currentUser} onClose={onClose} />;
  }
  if (!api.room) {
    return (
      <Dialog full title="妙妙工具" onClose={onClose}>
        <div className="min-h-full flex flex-col items-center justify-center gap-3 p-6 text-slate-600 text-sm">
          <span>正在进入房间…</span>
          <button className="pk-btn" onClick={api.leaveRoomView}>返回房间列表</button>
        </div>
      </Dialog>
    );
  }
  const RoomTable = api.room.mode === 'online' ? OnlinePokerTable : Table;
  return <RoomTable key={api.room.roomId + ':' + api.room.state.sessionId} api={api} members={members} currentUser={currentUser} onClose={onClose} />;
}
