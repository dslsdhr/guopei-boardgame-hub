import React, { useState, useMemo } from 'react';
import {
  X,
  Clock,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Pencil,
  Users,
  Minus,
  Plus,
  Search
} from 'lucide-react';
import {
  getWeekDays,
  addDays,
  parseYMD,
  formatYMD,
  parseCustomTimeString,
  formatEndMinutes,
  getTableStartLabel
} from '../utils/dateUtils';

const HOURS = [16, 17, 18, 19, 20];
const DAYTIME_QUICK_SLOTS = ['09:00', '09:30', '10:00', '13:00', '13:30', '14:00', '15:00', '21:00'];

function getMondayOfYmd(ymd) {
  const dt = parseYMD(ymd);
  const dow = dt.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diff);
  return formatYMD(dt);
}

export default function RescheduleModal({
  table,
  currentUser,
  adminToken,
  onClose,
  onSaved
}) {
  const seatedCount = (table.players || []).length;
  const minAllowedMax = Math.max(2, seatedCount);
  const isLockedForCreator = !adminToken && table.status === 'locked';

  const initStartStr = getTableStartLabel(table);
  const presetMatch = /^(\d{2}):00$/.exec(initStartStr);
  const initPresetHour = presetMatch ? Number(presetMatch[1]) : null;
  const isInitPreset = initPresetHour !== null && HOURS.includes(initPresetHour);

  const [gameName, setGameName] = useState(table.game_name || '');
  const [maxPlayers, setMaxPlayers] = useState(Math.max(minAllowedMax, table.max_players || 4));
  const [tagline, setTagline] = useState(table.tagline || '');
  const [notes, setNotes] = useState(table.notes || '');
  const [coverUrl, setCoverUrl] = useState(table.cover_url || '');
  const [coverCandidates, setCoverCandidates] = useState([]);
  const [searchingCover, setSearchingCover] = useState(false);

  const [viewWeekMonday, setViewWeekMonday] = useState(() => table.week_key || getMondayOfYmd(table.play_date));
  const [playDate, setPlayDate] = useState(table.play_date);
  const [useCustomTime, setUseCustomTime] = useState(!isInitPreset);
  const [startHour, setStartHour] = useState(isInitPreset ? initPresetHour : 18);
  const [customTimeText, setCustomTimeText] = useState(isInitPreset ? '14:00' : initStartStr);
  const [lockHours, setLockHours] = useState(table.lock_hours || 2);

  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const weekDays = useMemo(() => getWeekDays(viewWeekMonday), [viewWeekMonday]);

  const resolvedTimeState = useMemo(() => {
    if (!useCustomTime) {
      return {
        ok: true,
        startHour,
        startMin: startHour * 60,
        startTime: `${String(startHour).padStart(2, '0')}:00`,
        error: ''
      };
    }
    return parseCustomTimeString(customTimeText);
  }, [useCustomTime, startHour, customTimeText]);

  const handleShiftWeek = deltaDays => {
    if (isLockedForCreator) return;
    const nextMonday = addDays(viewWeekMonday, deltaDays);
    setViewWeekMonday(nextMonday);
    const nextDays = getWeekDays(nextMonday);
    if (!nextDays.some(d => d.ymd === playDate)) {
      setPlayDate(nextDays[0].ymd);
    }
  };

  const handleAdjustMaxPlayers = delta => {
    if (isLockedForCreator) return;
    setMaxPlayers(prev => Math.max(minAllowedMax, Math.min(24, prev + delta)));
  };

  const handleSearchCovers = async () => {
    const q = gameName.trim();
    if (!q) {
      setErrorMsg('请先填写活动 / 桌游名称再搜索封面');
      return;
    }
    setSearchingCover(true);
    setErrorMsg('');
    try {
      const [gstoneRes, coverRes] = await Promise.all([
        fetch(`/api/gstone/lookup?q=${encodeURIComponent(q)}`).then(r => r.json()).catch(() => ({ items: [] })),
        fetch(`/api/covers/search?q=${encodeURIComponent(q)}`).then(r => r.json()).catch(() => ({ items: [] }))
      ]);
      const gsCovers = (gstoneRes.items || [])
        .filter(it => it.remoteCover)
        .map(it => ({ remoteUrl: it.remoteCover, title: it.name }));
      const merged = [...gsCovers, ...(coverRes.items || [])].slice(0, 6);
      setCoverCandidates(merged);
      if (merged.length > 0) {
        setCoverUrl(merged[0].remoteUrl);
      }
    } catch {
      setErrorMsg('联网搜图失败，将保留原封面');
    } finally {
      setSearchingCover(false);
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setErrorMsg('');
    if (!gameName.trim()) {
      setErrorMsg('请填写活动 / 桌游名称');
      return;
    }
    if (maxPlayers < minAllowedMax) {
      setErrorMsg(`当前已有 ${seatedCount} 人报名，人数上限不能低于 ${minAllowedMax} 人`);
      return;
    }
    if (!resolvedTimeState.ok) {
      setErrorMsg(resolvedTimeState.error);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/tables/${table.id}/edit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Admin-Token': adminToken } : {})
        },
        body: JSON.stringify({
          memberId: currentUser?.id,
          gameName: gameName.trim(),
          maxPlayers,
          tagline: tagline.trim(),
          notes: notes.trim(),
          coverUrl,
          playDate,
          startHour: resolvedTimeState.startHour,
          startTime: resolvedTimeState.startTime,
          lockHours
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '保存修改失败');
        setSaving(false);
        return;
      }
      onSaved(data);
    } catch {
      setErrorMsg('网络异常，请重试');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
              <Pencil className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">编辑活动信息</h2>
              <p className="text-[11px] text-slate-400 truncate">
                分类：{table.category} · 发起人 {table.creator_name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭编辑窗口"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isLockedForCreator && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
              🀄 本麻将桌已满员锁桌，目前可修改活动名称、推荐语与备注；如需修改人数上限或时间请联系社长解锁。
            </div>
          )}

          {/* 1. Activity / Game Name & Optional Cover Search */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">1. 活动 / 桌游名称</label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={80}
                value={gameName}
                onChange={e => setGameName(e.target.value)}
                placeholder="请输入桌游、剧本或活动名称..."
                className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleSearchCovers}
                disabled={searchingCover}
                className="px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                {searchingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                换封面
              </button>
            </div>

            {coverCandidates.length > 0 && (
              <div className="pt-1">
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5">点击选择新封面图：</div>
                <div className="grid grid-cols-6 gap-2">
                  {coverCandidates.map((c, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCoverUrl(c.remoteUrl)}
                      className={`relative rounded-lg overflow-hidden border-2 aspect-square cursor-pointer ${
                        coverUrl === c.remoteUrl ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-transparent'
                      }`}
                    >
                      <img src={c.remoteUrl} alt={c.title} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Max Players Limit */}
          <div className={`p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 ${isLockedForCreator ? 'opacity-60' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">2. 本桌人数上限</span>
                <span className="text-[11px] text-slate-500">（当前已入座 {seatedCount} 人）</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isLockedForCreator || maxPlayers <= minAllowedMax}
                  onClick={() => handleAdjustMaxPlayers(-1)}
                  aria-label="减少人数上限"
                  className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-[52px] text-center text-sm font-extrabold text-indigo-700">
                  {maxPlayers} 人
                </span>
                <button
                  type="button"
                  disabled={isLockedForCreator || maxPlayers >= 24}
                  onClick={() => handleAdjustMaxPlayers(1)}
                  aria-label="增加人数上限"
                  className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <input
              type="range"
              disabled={isLockedForCreator}
              min={minAllowedMax}
              max={Math.max(18, maxPlayers)}
              value={maxPlayers}
              onChange={e => setMaxPlayers(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />

            {seatedCount > 2 && (
              <div className="text-[11px] text-slate-500">
                提示：已有 {seatedCount} 位同学在座位上，人数上限最低可调至 {seatedCount} 人。
              </div>
            )}
          </div>

          {/* 3. Date & Start Time */}
          <div className={isLockedForCreator ? 'opacity-60 pointer-events-none space-y-3' : 'space-y-3'}>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-slate-700">3. 约局日期与开始时间</label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleShiftWeek(-7)}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-600 flex items-center gap-0.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    上一周
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShiftWeek(7)}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-600 flex items-center gap-0.5 cursor-pointer"
                  >
                    下一周
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {weekDays.map(d => (
                  <button
                    key={d.ymd}
                    type="button"
                    onClick={() => setPlayDate(d.ymd)}
                    className={`py-2 px-1 rounded-xl border text-center transition-colors cursor-pointer ${
                      playDate === d.ymd
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">{d.weekdayLabel}</div>
                    <div className={`text-[10px] mt-0.5 ${playDate === d.ymd ? 'text-emerald-300' : 'text-slate-400'}`}>
                      {d.mmdd}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {HOURS.map(h => {
                  const active = !useCustomTime && startHour === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => {
                        setUseCustomTime(false);
                        setStartHour(h);
                        setErrorMsg('');
                      }}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {h}:00
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomTime(true);
                    setErrorMsg('');
                  }}
                  className={`py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                    useCustomTime
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  自定义
                </button>
              </div>

              {useCustomTime && (
                <div className="mt-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-semibold text-slate-500">周末/白天快捷点选：</span>
                    {DAYTIME_QUICK_SLOTS.map(slot => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          setCustomTimeText(slot);
                          setErrorMsg('');
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          customTimeText.trim() === slot
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      type="text"
                      inputMode="text"
                      maxLength={5}
                      value={customTimeText}
                      onChange={e => setCustomTimeText(e.target.value)}
                      onBlur={() => {
                        if (resolvedTimeState.ok) {
                          setCustomTimeText(resolvedTimeState.startTime);
                        }
                      }}
                      placeholder="按 24 小时制填写 HH:mm，如 09:30 或 14:00"
                      className={`sm:w-56 px-3.5 py-2 bg-white border rounded-xl text-sm font-bold tracking-wide focus:outline-none focus:ring-2 ${
                        resolvedTimeState.ok
                          ? 'border-emerald-400 focus:ring-emerald-500 text-slate-900'
                          : 'border-rose-400 focus:ring-rose-500 text-rose-700'
                      }`}
                    />
                    {resolvedTimeState.ok ? (
                      <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        格式有效：{resolvedTimeState.startTime} - {formatEndMinutes(resolvedTimeState.startMin + lockHours * 60)}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-rose-600 flex items-center gap-1">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {resolvedTimeState.error}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Duration */}
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <span className="text-xs font-bold text-slate-700">
                预计占用时长：{lockHours} 小时
                {resolvedTimeState.ok && (
                  <span className="text-slate-500 font-normal ml-1">
                    （{resolvedTimeState.startTime}-{formatEndMinutes(resolvedTimeState.startMin + lockHours * 60)}）
                  </span>
                )}
              </span>
              <input
                type="range"
                min={1}
                max={6}
                value={lockHours}
                onChange={e => setLockHours(Number(e.target.value))}
                className="w-36 accent-indigo-600"
              />
            </div>
          </div>

          {/* 4. Tagline & Notes */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">4. 推荐语 / 安利标语（选填）</label>
              <input
                type="text"
                maxLength={100}
                value={tagline}
                onChange={e => setTagline(e.target.value)}
                placeholder="如：新手友好包教包会 / 三缺一速来！"
                className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">备注说明（选填）</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="如：活动室203集合 / 剧本简介..."
                className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm"
              />
            </div>
          </div>

          {/* Submit */}
          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              保存修改
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
