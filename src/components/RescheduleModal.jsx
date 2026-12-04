import React, { useState, useMemo } from 'react';
import {
  X,
  Clock,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  CalendarClock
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
  const initStartStr = getTableStartLabel(table);
  const presetMatch = /^(\d{2}):00$/.exec(initStartStr);
  const initPresetHour = presetMatch ? Number(presetMatch[1]) : null;
  const isInitPreset = initPresetHour !== null && HOURS.includes(initPresetHour);

  const [viewWeekMonday, setViewWeekMonday] = useState(() => table.week_key || getMondayOfYmd(table.play_date));
  const [playDate, setPlayDate] = useState(table.play_date);
  const [useCustomTime, setUseCustomTime] = useState(!isInitPreset);
  const [startHour, setStartHour] = useState(isInitPreset ? initPresetHour : 18);
  const [customTimeText, setCustomTimeText] = useState(isInitPreset ? '14:00' : initStartStr);
  const [lockHours, setLockHours] = useState(table.lock_hours || 2);
  const [notes, setNotes] = useState(table.notes || '');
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
    const nextMonday = addDays(viewWeekMonday, deltaDays);
    setViewWeekMonday(nextMonday);
    const nextDays = getWeekDays(nextMonday);
    if (!nextDays.some(d => d.ymd === playDate)) {
      setPlayDate(nextDays[0].ymd);
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setErrorMsg('');
    if (!resolvedTimeState.ok) {
      setErrorMsg(resolvedTimeState.error);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/tables/${table.id}/reschedule`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Admin-Token': adminToken } : {})
        },
        body: JSON.stringify({
          memberId: currentUser?.id,
          playDate,
          startHour: resolvedTimeState.startHour,
          startTime: resolvedTimeState.startTime,
          lockHours,
          notes
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '修改时间失败');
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
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">修改约局日期与时间</h2>
              <p className="text-[11px] text-slate-400 truncate">《{table.game_name}》· 桌主 {table.creator_name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭修改时间窗口"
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

          {/* 1. Date & Week Switcher */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700">1. 选择新日期</label>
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

          {/* 2. Start Time */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">2. 选择新开始时间</label>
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
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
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
                className={`py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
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

          {/* 3. Duration */}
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

          {/* 4. Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">牌桌备注（可顺便补充改期说明）</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="如：改到周日下午2点开局 / 活动室203集合..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm"
            />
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
              保存新时间
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
