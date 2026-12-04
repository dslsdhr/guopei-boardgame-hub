import React, { useState } from 'react';
import {
  Clock,
  Lock,
  Package,
  AlertTriangle,
  Sparkles,
  Crown,
  UserPlus,
  LogOut,
  Trash2,
  Unlock,
  XCircle,
  RotateCcw,
  HandHeart,
  Share2,
  CalendarClock,
  X
} from 'lucide-react';
import {
  formatPlayDateBadge,
  shortenClassName,
  getTableStartLabel,
  getTableEndLabel
} from '../utils/dateUtils';

function SeatSlot({ seatIndex, player, isMe, isOpen, onJoin, onAdminKick, isAdmin }) {
  if (player) {
    return (
      <div
        className={`relative flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border text-left transition-colors min-h-[44px] ${
          isMe
            ? 'bg-amber-50 border-amber-400 text-amber-950 shadow-xs'
            : 'bg-white border-slate-200/90 text-slate-800'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-[13px] font-bold leading-snug flex items-center gap-1 flex-wrap">
            <span className="break-all">{player.member_name}</span>
            {isMe && <span className="text-[10px] text-amber-700 font-semibold shrink-0">(我)</span>}
          </div>
          <div className="text-[10px] text-slate-500 truncate leading-tight mt-0.5">
            {shortenClassName(player.member_class)}
          </div>
        </div>
        {isAdmin && (
          <button
            onClick={() => onAdminKick(player)}
            title="移出该成员"
            aria-label={`移出 ${player.member_name}`}
            className="w-5 h-5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      disabled={!isOpen}
      onClick={onJoin}
      className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed min-h-[44px] text-xs font-medium transition-colors ${
        isOpen
          ? 'border-slate-300 bg-slate-50/70 text-slate-500 hover:border-emerald-500 hover:bg-emerald-50/60 hover:text-emerald-700 cursor-pointer'
          : 'border-slate-200 bg-slate-100/60 text-slate-400 cursor-not-allowed'
      }`}
    >
      <UserPlus className="w-3.5 h-3.5 opacity-75" />
      <span>空座 {seatIndex + 1}</span>
    </button>
  );
}

export default function TableCard({
  table,
  currentUser,
  isAdmin,
  isHighlighted,
  members,
  onJoin,
  onLeave,
  onSpecialRole,
  onProvideGame,
  onCancelTable,
  onReschedule,
  onShare,
  onAdminAction
}) {
  const [showExplainPrompt, setShowExplainPrompt] = useState(false);
  const [showAdminAddPicker, setShowAdminAddPicker] = useState(false);
  const [adminAddMemberId, setAdminAddMemberId] = useState('');

  const players = table.players || [];
  const isLargeTable = table.max_players >= 8;
  const isMediumTable = table.max_players >= 5 && table.max_players <= 7;
  const isSeated = currentUser ? players.some(p => p.member_id === currentUser.id) : false;
  const isSpecialHolder = currentUser && table.special_role_member_id === currentUser.id;
  const isCreator = currentUser && table.creator_member_id === currentUser.id;
  const isFull = players.length >= table.max_players;
  const isTimeEnded = Boolean(table.time_ended);
  const isEnded = Boolean(table.is_ended) || table.status === 'closed';
  const canJoinSeat = table.status === 'open' && !isEnded && !isSeated && !isFull;
  const canReschedule = Boolean(onReschedule) && (isAdmin || (isCreator && table.status === 'open' && !isEnded));

  // Split seats into top arc and bottom arc around the table for <= 7 seats
  const totalSeats = table.max_players;
  const seatSlots = Array.from({ length: totalSeats }, (_, idx) => players[idx] || null);
  const topCount = Math.ceil(totalSeats / 2);
  const topSeats = seatSlots.slice(0, topCount);
  const bottomSeats = seatSlots.slice(topCount);

  const sourceBadge = (() => {
    if (table.game_source === '社内提供') {
      return {
        cls: 'bg-emerald-600 text-white border-emerald-500',
        label: '社内提供',
        icon: Package
      };
    }
    if (table.game_source === '自备') {
      return {
        cls: 'bg-indigo-600 text-white border-indigo-500',
        label: table.source_provider ? `自备 · ${table.source_provider}` : '玩家自备',
        icon: Sparkles
      };
    }
    return {
      cls: 'bg-amber-500 text-white border-amber-400',
      label: '来源待定 · 缺桌游',
      icon: AlertTriangle
    };
  })();
  const SourceIcon = sourceBadge.icon;

  const feltClass =
    table.status === 'closed'
      ? 'felt-closed border-slate-500/40 grayscale opacity-80'
      : isTimeEnded
      ? 'felt-closed border-slate-500/40 opacity-90'
      : table.status === 'locked'
      ? 'felt-locked border-amber-500/60'
      : 'felt-surface border-emerald-900/50';

  return (
    <div
      id={`table-card-${table.id}`}
      className={`relative pt-3.5 flex flex-col scroll-mt-28 ${
        isLargeTable ? 'md:col-span-2' : 'col-span-1'
      } ${isEnded ? 'opacity-80 hover:opacity-100 transition-opacity' : ''}`}
    >
      {/* Top-Center Game Source Plaque */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold shadow-sm border whitespace-nowrap ${
            isEnded ? 'bg-slate-600 text-slate-100 border-slate-500' : sourceBadge.cls
          }`}
        >
          <SourceIcon className="w-3.5 h-3.5" />
          {sourceBadge.label}
        </span>
        {table.game_source === '待定' && table.status === 'open' && !isEnded && (
          <button
            onClick={() => onProvideGame(table)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-amber-700 border border-amber-300 shadow-xs hover:bg-amber-50 cursor-pointer whitespace-nowrap"
          >
            <HandHeart className="w-3 h-3" />
            我来提供
          </button>
        )}
      </div>

      {/* Main Hall Table Container */}
      <div
        className={`flex-1 bg-white rounded-3xl border shadow-xs transition-all hover:shadow-md p-3.5 sm:p-4 pt-5 flex flex-col justify-between gap-3 ${
          isHighlighted
            ? 'border-emerald-500 ring-4 ring-emerald-400/50 shadow-lg'
            : isEnded
            ? 'border-slate-200 bg-slate-50/75'
            : table.status === 'locked'
            ? 'border-amber-300 ring-1 ring-amber-200/70'
            : 'border-slate-200/90'
        }`}
      >
        {/* Header Meta Row: Time + Category + Seat Counter */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-white text-xs font-bold ${
                isEnded ? 'bg-slate-600' : 'bg-slate-900'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${isEnded ? 'text-slate-300' : 'text-emerald-400'}`} />
              {formatPlayDateBadge(table.play_date)} {getTableStartLabel(table)}
            </span>
            {canReschedule && (
              <button
                type="button"
                onClick={() => onReschedule(table)}
                title="修改本桌约局日期与时间"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-colors cursor-pointer"
              >
                <CalendarClock className="w-3 h-3" />
                改时间
              </button>
            )}
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold">
              {table.category}
            </span>
            {table.mahjong_rule && (
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold">
                {table.mahjong_rule}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isTimeEnded && table.status !== 'closed' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-500 text-white text-[11px] font-bold">
                已结束
              </span>
            )}
            {!isTimeEnded && table.status === 'locked' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-bold">
                <Lock className="w-3 h-3" />
                已满锁桌
              </span>
            )}
            {table.status === 'closed' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-500 text-white text-[11px] font-bold">
                已关闭
              </span>
            )}
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                isFull
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-indigo-50 text-indigo-700'
              }`}
            >
              {players.length}/{table.max_players}人
              {table.min_players !== table.max_players ? ` (${table.min_players}人起)` : ''}
            </span>
          </div>
        </div>

        {/* QQ Game Hall Tabletop + Surrounding Chairs */}
        {!isLargeTable ? (
          <div className="space-y-2">
            {/* Top Chairs */}
            <div className={`grid gap-2 ${topSeats.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {topSeats.map((p, i) => (
                <SeatSlot
                  key={i}
                  seatIndex={i}
                  player={p}
                  isMe={currentUser && p?.member_id === currentUser.id}
                  isOpen={canJoinSeat}
                  onJoin={() => onJoin(table)}
                  isAdmin={isAdmin}
                  onAdminKick={pl => onAdminAction(table.id, { action: 'remove_player', memberId: pl.member_id })}
                />
              ))}
            </div>

            {/* Center Felt Tabletop with Real Cover */}
            <div
              className={`rounded-2xl border-2 p-3 text-white flex items-center gap-3.5 ${feltClass} ${
                isMediumTable ? 'py-3.5' : ''
              }`}
            >
              <img
                src={table.cover_url}
                alt={table.game_name}
                loading="lazy"
                onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-amber-200/30 shadow-md shrink-0 bg-slate-800"
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-sm sm:text-base leading-snug line-clamp-2 text-white">
                  {table.game_name}
                </h3>
                {table.tagline && (
                  <p className="text-[11px] sm:text-xs font-semibold text-amber-200 bg-amber-400/15 border border-amber-300/30 px-2 py-0.5 rounded-lg mt-1 line-clamp-2 leading-snug">
                    ✨ {table.tagline}
                  </p>
                )}
                <p className="text-[11px] text-emerald-200/90 mt-1">
                  预计占用 {table.lock_hours}h（{getTableStartLabel(table)}-{getTableEndLabel(table)}）· 桌主 {table.creator_name}
                </p>
                {table.notes && (
                  <p className="text-xs text-amber-200/95 mt-1 line-clamp-2 bg-black/25 px-2 py-1 rounded-lg">
                    {table.notes}
                  </p>
                )}
                {table.status === 'closed' && table.close_reason && (
                  <p className="text-xs text-rose-200 mt-1 font-semibold bg-rose-950/60 px-2 py-1 rounded-lg">
                    {table.close_reason}
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Chairs */}
            <div
              className={`grid gap-2 ${
                bottomSeats.length >= 3
                  ? 'grid-cols-3'
                  : bottomSeats.length === 1
                  ? 'grid-cols-1 max-w-[60%] mx-auto'
                  : 'grid-cols-2'
              }`}
            >
              {bottomSeats.map((p, i) => (
                <SeatSlot
                  key={topCount + i}
                  seatIndex={topCount + i}
                  player={p}
                  isMe={currentUser && p?.member_id === currentUser.id}
                  isOpen={canJoinSeat}
                  onJoin={() => onJoin(table)}
                  isAdmin={isAdmin}
                  onAdminKick={pl => onAdminAction(table.id, { action: 'remove_player', memberId: pl.member_id })}
                />
              ))}
            </div>
          </div>
        ) : (
          /* Large Party / Social Deduction Long Banquet Table (8-18 players) */
          <div className="space-y-2.5">
            <div className={`rounded-2xl border-2 p-3.5 text-white flex items-center gap-4 ${feltClass}`}>
              <img
                src={table.cover_url}
                alt={table.game_name}
                loading="lazy"
                onError={e => { e.currentTarget.src = '/covers/cat_social.jpg'; }}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border-2 border-amber-200/30 shadow-md shrink-0 bg-slate-800"
              />
              <div className="min-w-0 flex-1">
                <div className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 text-emerald-200 mb-1">
                  多人大型圆桌 · {table.max_players}人席位
                </div>
                <h3 className="font-bold text-base sm:text-lg leading-snug text-white">
                  {table.game_name}
                </h3>
                {table.tagline && (
                  <p className="text-xs font-semibold text-amber-200 bg-amber-400/15 border border-amber-300/30 px-2.5 py-1 rounded-lg mt-1 leading-snug">
                    ✨ {table.tagline}
                  </p>
                )}
                <p className="text-xs text-emerald-200/90 mt-1">
                  预计占用 {table.lock_hours}h（{getTableStartLabel(table)}-{getTableEndLabel(table)}）· 桌主 {table.creator_name}
                </p>
                {table.notes && (
                  <p className="text-xs text-amber-200/95 mt-1.5 bg-black/25 px-2.5 py-1 rounded-lg">
                    {table.notes}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {seatSlots.map((p, i) => (
                <SeatSlot
                  key={i}
                  seatIndex={i}
                  player={p}
                  isMe={currentUser && p?.member_id === currentUser.id}
                  isOpen={canJoinSeat}
                  onJoin={() => onJoin(table)}
                  isAdmin={isAdmin}
                  onAdminKick={pl => onAdminAction(table.id, { action: 'remove_player', memberId: pl.member_id })}
                />
              ))}
            </div>
          </div>
        )}

        {/* Special Role Slot (讲规人 / 主持人 / 说书人 / KP / DM) */}
        {table.special_role_title && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/90 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-bold text-slate-700">{table.special_role_title}：</span>
              {table.special_role_member_id ? (
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {table.special_role_name}
                  <span className="text-[11px] text-slate-500 ml-1">
                    ({table.category === '德美毛'
                      ? table.special_role_seated
                        ? '上桌兼任'
                        : '场外纯讲规·不占座'
                      : '独立主持位·不占座'})
                  </span>
                </span>
              ) : (
                <span className="text-xs text-amber-700 font-medium">
                  {isEnded ? '未设主持' : '虚位以待 · 招募中'}
                </span>
              )}
            </div>

            {table.status === 'open' && !isEnded && (
              <div className="flex items-center gap-1.5">
                {!table.special_role_member_id ? (
                  table.category === '德美毛' ? (
                    <button
                      onClick={() => setShowExplainPrompt(v => !v)}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition-colors cursor-pointer"
                    >
                      我来当讲规人
                    </button>
                  ) : (
                    <button
                      onClick={() => onSpecialRole(table, { action: 'claim', seated: false })}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition-colors cursor-pointer"
                    >
                      认领{table.special_role_title}
                    </button>
                  )
                ) : isSpecialHolder ? (
                  <button
                    onClick={() => onSpecialRole(table, { action: 'leave' })}
                    className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    卸任{table.special_role_title}
                  </button>
                ) : null}
                {isAdmin && table.special_role_member_id && (
                  <button
                    onClick={() => onAdminAction(table.id, { action: 'clear_special_role' })}
                    className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-semibold cursor-pointer"
                  >
                    清空
                  </button>
                )}
              </div>
            )}

            {showExplainPrompt && table.category === '德美毛' && !table.special_role_member_id && (
              <div className="w-full pt-2 mt-1 border-t border-slate-200 flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-slate-600 font-medium">选择讲规方式：</span>
                <button
                  onClick={() => {
                    setShowExplainPrompt(false);
                    onSpecialRole(table, { action: 'claim', seated: true });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  上桌边玩边讲（占1座）
                </button>
                <button
                  onClick={() => {
                    setShowExplainPrompt(false);
                    onSpecialRole(table, { action: 'claim', seated: false });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  仅场外讲规（不上桌占座）
                </button>
              </div>
            )}
          </div>
        )}

        {/* Footer Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
          {table.status === 'closed' ? (
            <div className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-500 font-semibold text-xs text-center min-h-[44px] flex items-center justify-center">
              该牌桌已关闭
            </div>
          ) : isTimeEnded ? (
            <div className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-500 font-semibold text-xs text-center min-h-[44px] flex items-center justify-center">
              本场活动已结束
            </div>
          ) : table.status === 'open' ? (
            isSeated ? (
              <button
                onClick={() => onLeave(table)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs sm:text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                取消报名（离座）
              </button>
            ) : isFull ? (
              <div className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-500 font-semibold text-xs sm:text-sm text-center min-h-[44px] flex items-center justify-center">
                本桌当前已满员
              </div>
            ) : (
              <button
                onClick={() => onJoin(table)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer min-h-[44px]"
              >
                <UserPlus className="w-4 h-4" />
                加入本桌
              </button>
            )
          ) : (
            <div className="flex-1 py-2.5 px-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold text-xs text-center min-h-[44px] flex items-center justify-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              麻将已凑齐4人锁定，不可自行退出
            </div>
          )}

          {!isEnded && onShare && (
            <button
              onClick={() => onShare(table)}
              title="生成招募海报分享到微信群"
              className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors cursor-pointer min-h-[44px] shrink-0"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>分享招人</span>
            </button>
          )}

          {table.status === 'open' && !isEnded && isCreator && !isAdmin && (
            <button
              onClick={() => onCancelTable(table)}
              title="解散我创建的牌桌"
              className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold transition-colors cursor-pointer min-h-[44px]"
            >
              <Trash2 className="w-4 h-4" />
              解散
            </button>
          )}
        </div>

        {/* Club President Admin Control Strip */}
        {isAdmin && (
          <div className="pt-2 border-t border-dashed border-amber-300 space-y-2">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-amber-800">社长管控：</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {onReschedule && table.status !== 'closed' && (
                  <button
                    onClick={() => onReschedule(table)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer"
                  >
                    <CalendarClock className="w-3 h-3" />
                    改时间
                  </button>
                )}
                <button
                  onClick={() => setShowAdminAddPicker(v => !v)}
                  className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold cursor-pointer"
                >
                  +指定加人
                </button>
                {table.status === 'locked' && (
                  <button
                    onClick={() => onAdminAction(table.id, { action: 'unlock' })}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold cursor-pointer"
                  >
                    <Unlock className="w-3 h-3" />
                    解锁麻将桌
                  </button>
                )}
                {table.status === 'closed' && (
                  <button
                    onClick={() => onAdminAction(table.id, { action: 'reopen' })}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-[11px] font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    重新开放
                  </button>
                )}
                {table.status === 'open' && (
                  <button
                    onClick={() => onAdminAction(table.id, { action: 'close', reason: '社长手动关闭' })}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    <XCircle className="w-3 h-3" />
                    关闭
                  </button>
                )}
                <button
                  onClick={() => {
                    if (window.confirm(`确定永久删除牌桌《${table.game_name}》吗？`)) {
                      onAdminAction(table.id, { action: 'delete' });
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  删桌
                </button>
              </div>
            </div>

            {showAdminAddPicker && (
              <div className="flex items-center gap-2">
                <select
                  value={adminAddMemberId}
                  onChange={e => setAdminAddMemberId(e.target.value)}
                  className="flex-1 text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  <option value="">选择成员直接安排入座...</option>
                  {members.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.class_name} - {m.name}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!adminAddMemberId}
                  onClick={() => {
                    onAdminAction(table.id, { action: 'add_player', memberId: Number(adminAddMemberId) });
                    setAdminAddMemberId('');
                    setShowAdminAddPicker(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  塞入座位
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
