import React, { useState, useMemo } from 'react';
import {
  X,
  AlertTriangle,
  Search,
  CheckCircle2,
  Clock,
  Users,
  Package,
  Sparkles,
  Crown,
  Loader2
} from 'lucide-react';
import {
  getWeekDays,
  parseCustomTimeString,
  formatEndMinutes,
  getTableStartMin,
  getTableEndMin,
  getTableStartLabel,
  getTableEndLabel
} from '../utils/dateUtils';

const CATEGORIES = [
  { id: '德美毛', label: '德美毛', special: '讲规人' },
  { id: '麻将', label: '麻将', special: '' },
  { id: '扑克', label: '扑克', special: '' },
  { id: '狼人杀', label: '狼人杀', special: '主持人' },
  { id: '血染钟楼', label: '血染钟楼', special: '说书人' },
  { id: '身份类', label: '其他身份类', special: '' },
  { id: '跑团', label: '跑团 TRPG', special: 'KP' },
  { id: '剧本杀', label: '剧本杀', special: 'DM' }
];

const HOURS = [16, 17, 18, 19, 20];
const DAYTIME_QUICK_SLOTS = ['09:00', '09:30', '10:00', '13:00', '13:30', '14:00', '15:00', '21:00'];

const MAHJONG_RULES = ['立直麻将', '国标麻将', '四川麻将', '其他'];

const POKER_PRESETS = [
  { name: '掼蛋', seats: 4 },
  { name: '斗地主', seats: 3 },
  { name: '德州扑克', seats: 6 },
  { name: '够级', seats: 6 },
  { name: '保皇', seats: 5 },
  { name: '自定义', seats: 4 }
];

function pickBestClubPoker(pokerGames, presetName = '掼蛋', availMap = {}) {
  if (!pokerGames || pokerGames.length === 0) return null;
  const preferGuandan = presetName === '掼蛋';
  const sorted = [...pokerGames].sort((a, b) => {
    const aIsGd = a.name.includes('掼蛋') ? 1 : 0;
    const bIsGd = b.name.includes('掼蛋') ? 1 : 0;
    return preferGuandan ? bIsGd - aIsGd : aIsGd - bIsGd;
  });
  return sorted.find(g => !availMap[g.id]?.blockedReason) || sorted[0];
}

export default function CreateTableModal({
  selectedWeek,
  serverDate,
  currentUser,
  games,
  existingTables,
  mahjongConfig,
  initialGame,
  onClose,
  onCreated
}) {
  const weekDays = useMemo(() => getWeekDays(selectedWeek), [selectedWeek]);
  const defaultDay = useMemo(() => {
    const foundToday = weekDays.find(d => d.ymd === serverDate);
    if (foundToday) return foundToday.ymd;
    return weekDays[4]?.ymd || weekDays[0]?.ymd; // Default Friday if viewing another week
  }, [weekDays, serverDate]);

  const defaultClubGame = useMemo(() => {
    if (initialGame) return initialGame;
    return games.find(g => g.is_available && g.stock_count > 0 && g.category === '德美毛') || null;
  }, []);

  const [category, setCategory] = useState(initialGame?.category || '德美毛');
  const [playDate, setPlayDate] = useState(defaultDay);
  const [startHour, setStartHour] = useState(18);
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [customTimeText, setCustomTimeText] = useState('14:00');
  const [gameSource, setGameSource] = useState(defaultClubGame ? '社内提供' : '自备');
  const [selectedGameId, setSelectedGameId] = useState(defaultClubGame?.id || null);
  const [customGameName, setCustomGameName] = useState('');
  const [sourceProvider, setSourceProvider] = useState(currentUser?.name || '');

  // Mahjong specific
  const [mahjongPreset, setMahjongPreset] = useState('立直麻将');
  const [mahjongCustomRule, setMahjongCustomRule] = useState('');

  // Poker specific
  const [pokerPreset, setPokerPreset] = useState(
    initialGame?.category === '扑克' && !initialGame.name.includes('掼蛋') ? '斗地主' : '掼蛋'
  );
  const [pokerCustomName, setPokerCustomName] = useState('');

  // Players & Duration
  const [maxPlayers, setMaxPlayers] = useState(
    initialGame?.category === '扑克' && !initialGame.name.includes('掼蛋')
      ? 3
      : defaultClubGame
      ? Math.min(defaultClubGame.max_players, 12)
      : 4
  );
  const [minPlayers, setMinPlayers] = useState(defaultClubGame ? Math.max(2, defaultClubGame.min_players) : 2);
  const [lockHours, setLockHours] = useState(defaultClubGame?.lock_hours || 2);

  // Special role mode & Tagline
  const [creatorMode, setCreatorMode] = useState(
    initialGame && initialGame.category !== '德美毛' ? 'player' : 'player_and_special'
  );
  const [tagline, setTagline] = useState(
    initialGame?.category === '扑克' || initialGame?.category === '麻将'
      ? ''
      : defaultClubGame?.tagline || ''
  );
  const [isTaglineManual, setIsTaglineManual] = useState(false);
  const [notes, setNotes] = useState('');

  // Cover search
  const [coverUrl, setCoverUrl] = useState('');
  const [coverCandidates, setCoverCandidates] = useState([]);
  const [searchingCover, setSearchingCover] = useState(false);

  // Alerts / confirmation
  const [pendingAlertBanner, setPendingAlertBanner] = useState(false);
  const [confirmDialogWarnings, setConfirmDialogWarnings] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Filter club available games by category
  const categoryClubGames = useMemo(() => {
    return games.filter(g => {
      if (!g.is_available || g.stock_count <= 0) return false;
      if (category === '德美毛') return g.category === '德美毛';
      if (category === '狼人杀') return g.category === '狼人杀' || g.name.includes('狼人杀');
      if (category === '血染钟楼') return g.category === '血染钟楼' || g.name.includes('血染钟楼');
      if (category === '身份类') return g.category === '身份类';
      if (category === '跑团') return g.category === '跑团';
      if (category === '剧本杀') return g.category === '剧本杀';
      if (category === '扑克') return g.category === '扑克';
      return false;
    });
  }, [games, category]);

  // Reset sensible defaults ONLY when user switches category (never re-trigger on background SSE refreshes)
  const handleCategoryChange = nextCat => {
    setCategory(nextCat);
    setErrorMsg('');
    setCoverUrl('');
    setCoverCandidates([]);
    setCustomGameName('');
    setIsTaglineManual(false);

    if (nextCat === '麻将') {
      setSelectedGameId(null);
      setMinPlayers(4);
      setMaxPlayers(4);
      setLockHours(mahjongConfig?.lockHours || 2);
      setCreatorMode('player');
      setGameSource((mahjongConfig?.clubStock || 0) > 0 ? '社内提供' : '自备');
      setTagline('');
    } else if (nextCat === '扑克') {
      const pokerAvail = games.filter(g => g.category === '扑克' && g.is_available && g.stock_count > 0);
      const bestPoker = pickBestClubPoker(pokerAvail, '掼蛋');
      setPokerPreset('掼蛋');
      setSelectedGameId(bestPoker?.id || null);
      setMinPlayers(2);
      setMaxPlayers(4);
      setLockHours(bestPoker?.lock_hours || 1);
      setCreatorMode('player');
      setGameSource(pokerAvail.length > 0 ? '社内提供' : '自备');
      setTagline('');
    } else {
      const avail = games.filter(g => g.is_available && g.stock_count > 0 && g.category === nextCat);
      if (avail.length > 0) {
        setGameSource('社内提供');
        const first = avail[0];
        setSelectedGameId(first.id);
        setMinPlayers(Math.max(2, first.min_players));
        setMaxPlayers(Math.min(first.max_players, 8));
        setLockHours(first.lock_hours);
        setTagline(first.tagline || '');
      } else {
        setGameSource('自备');
        setSelectedGameId(null);
        setMinPlayers(2);
        setMaxPlayers(nextCat === '狼人杀' || nextCat === '血染钟楼' ? 8 : 6);
        setLockHours(nextCat === '跑团' || nextCat === '剧本杀' ? 3 : 2);
        setTagline('');
      }
      if (nextCat === '德美毛') {
        setCreatorMode('player_and_special');
      } else {
        setCreatorMode('player');
      }
    }
  };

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

  // Compute stock availability map for club games on playDate + resolved startMin
  const gameAvailabilityMap = useMemo(() => {
    const map = {};
    const curStartMin = resolvedTimeState.ok ? resolvedTimeState.startMin : 18 * 60;
    for (const g of categoryClubGames) {
      const curEndMin = curStartMin + g.lock_hours * 60;
      const sameDay = existingTables.filter(
        t => t.play_date === playDate && t.game_id === g.id && t.game_source === '社内提供' && t.status !== 'closed'
      );
      let blockedReason = '';
      let peakUsed = 0;
      const checkPoints = [
        curStartMin,
        ...sameDay.map(getTableStartMin).filter(p => p > curStartMin && p < curEndMin)
      ];
      for (const p of checkPoints) {
        const overlap = sameDay.filter(t => getTableStartMin(t) <= p && p < getTableEndMin(t));
        if (overlap.length > peakUsed) peakUsed = overlap.length;
        if (!blockedReason && overlap.length >= g.stock_count) {
          blockedReason = `${getTableStartLabel(overlap[0])}-${getTableEndLabel(overlap[0])} 已被借满`;
        }
      }
      const sameDayHint = !blockedReason && sameDay.length > 0
        ? `当天 ${sameDay.map(t => getTableStartLabel(t)).join('/')} 已有局`
        : '';
      map[g.id] = { blockedReason, sameDayHint, peakUsed };
    }
    return map;
  }, [categoryClubGames, existingTables, playDate, resolvedTimeState]);

  const handleSourceSwitch = src => {
    setGameSource(src);
    setErrorMsg('');
    setPendingAlertBanner(src === '待定');

    if (category === '麻将') {
      if (!isTaglineManual) setTagline('');
      return;
    }

    if (category === '扑克') {
      if (src === '社内提供') {
        const target =
          categoryClubGames.find(g => g.id === selectedGameId && !gameAvailabilityMap[g.id]?.blockedReason) ||
          pickBestClubPoker(categoryClubGames, pokerPreset, gameAvailabilityMap);
        setSelectedGameId(target?.id || null);
        if (target) setLockHours(target.lock_hours);
      } else {
        setSelectedGameId(null);
      }
      if (!isTaglineManual) setTagline('');
      return;
    }

    if (src === '社内提供') {
      const target = categoryClubGames.find(g => g.id === selectedGameId) || categoryClubGames[0] || null;
      setSelectedGameId(target?.id || null);
      if (target) {
        setMinPlayers(Math.max(2, target.min_players));
        setMaxPlayers(Math.min(target.max_players, 12));
        setLockHours(target.lock_hours);
        setCoverUrl(target.cover_url || '');
        if (!isTaglineManual) setTagline(target.tagline || '');
      } else if (!isTaglineManual) {
        setTagline('');
      }
    } else {
      // Switched to 自备 or 待定: clear club selection & reset auto-tagline so previous club game tagline never leaks!
      setSelectedGameId(null);
      setCoverUrl('');
      setCoverCandidates([]);
      if (!isTaglineManual) {
        const matched = customGameName.trim()
          ? games.find(g => g.name.toLowerCase() === customGameName.trim().toLowerCase())
          : null;
        setTagline(matched?.tagline || '');
      }
    }
  };

  const handleCustomGameNameChange = val => {
    setCustomGameName(val);
    if (!isTaglineManual) {
      const trimmed = val.trim().toLowerCase();
      const matched = trimmed ? games.find(g => g.name.toLowerCase() === trimmed) : null;
      setTagline(matched?.tagline || '');
    }
  };

  const handleSelectClubGame = g => {
    const st = gameAvailabilityMap[g.id];
    if (st?.blockedReason) return;
    setSelectedGameId(g.id);
    setMinPlayers(Math.max(2, g.min_players));
    setMaxPlayers(Math.min(g.max_players, 12));
    setLockHours(g.lock_hours);
    setCoverUrl(g.cover_url);
    setIsTaglineManual(false);
    setTagline(g.tagline || '');
  };

  const handleSearchCovers = async () => {
    const q = category === '扑克'
      ? (pokerPreset === '自定义' ? pokerCustomName : pokerPreset)
      : customGameName;
    if (!q || !q.trim()) {
      setErrorMsg('请先输入桌游或玩法名称再搜索封面');
      return;
    }
    setSearchingCover(true);
    setErrorMsg('');
    try {
      const [gstoneRes, coverRes] = await Promise.all([
        fetch(`/api/gstone/lookup?q=${encodeURIComponent(q.trim())}`).then(r => r.json()).catch(() => ({ items: [] })),
        fetch(`/api/covers/search?q=${encodeURIComponent(q.trim())}`).then(r => r.json()).catch(() => ({ items: [] }))
      ]);
      const gsCovers = (gstoneRes.items || [])
        .filter(it => it.remoteCover)
        .map(it => ({ remoteUrl: it.remoteCover, title: it.name }));
      const merged = [...gsCovers, ...(coverRes.items || [])].slice(0, 6);
      setCoverCandidates(merged);
      if (merged.length > 0) {
        setCoverUrl(merged[0].remoteUrl);
      }
      if (gstoneRes.items?.[0] && category !== '麻将' && category !== '扑克') {
        const top = gstoneRes.items[0];
        if (top.maxPlayers) setMaxPlayers(Math.min(18, Math.max(2, top.maxPlayers)));
        if (top.lockHours) setLockHours(Math.min(6, Math.max(1, top.lockHours)));
      }
    } catch {
      setErrorMsg('联网搜图失败，提交时将自动匹配分类封面');
    } finally {
      setSearchingCover(false);
    }
  };

  const buildPayload = () => {
    const mahjongRule = category === '麻将'
      ? (mahjongPreset === '其他' ? mahjongCustomRule.trim() : mahjongPreset)
      : '';
    const pokerVariant = category === '扑克'
      ? (pokerPreset === '自定义' ? pokerCustomName.trim() : pokerPreset)
      : '';

    const selectedClubGame = selectedGameId ? games.find(g => g.id === selectedGameId) : null;
    const finalGameName =
      category === '麻将'
        ? `麻将 · ${mahjongRule}`
        : category === '扑克'
        ? pokerVariant
        : gameSource === '社内提供'
        ? selectedClubGame?.name || ''
        : customGameName.trim();

    return {
      creatorMemberId: currentUser.id,
      playDate,
      startHour: resolvedTimeState.ok ? resolvedTimeState.startHour : startHour,
      startTime: resolvedTimeState.ok ? resolvedTimeState.startTime : customTimeText.trim(),
      category,
      gameSource,
      gameId: gameSource === '社内提供' ? selectedGameId : null,
      gameName: finalGameName,
      sourceProvider,
      minPlayers,
      maxPlayers,
      lockHours,
      mahjongRule,
      pokerVariant,
      creatorMode,
      tagline: tagline.trim(),
      notes,
      coverUrl,
      creatorJoinsSeat: creatorMode === 'player' || creatorMode === 'player_and_special',
      creatorClaimsSpecial: creatorMode === 'player_and_special' || creatorMode === 'special_only'
    };
  };

  const handleSubmit = async (skipPrecheck = false) => {
    setErrorMsg('');
    if (!resolvedTimeState.ok) {
      setErrorMsg(resolvedTimeState.error);
      return;
    }
    const payload = buildPayload();

    if (category === '麻将' && !payload.mahjongRule) {
      setErrorMsg('请填写具体的麻将规则名称');
      return;
    }
    if (category === '扑克' && !payload.pokerVariant) {
      setErrorMsg('请输入扑克自定义玩法名称');
      return;
    }
    if (category === '扑克' && gameSource === '社内提供' && !payload.gameId) {
      setErrorMsg('请选择要借用的社内扑克类型，或切换为【自备/待定】');
      return;
    }
    if (category !== '麻将' && category !== '扑克') {
      if (gameSource === '社内提供' && !payload.gameId) {
        setErrorMsg('请选择一款社内已入库且当前时段可用的桌游');
        return;
      }
      if (gameSource !== '社内提供' && !payload.gameName) {
        setErrorMsg('请输入桌游 / 剧本 / 跑团模组名称');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (!skipPrecheck) {
        const preRes = await fetch('/api/tables/precheck', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const preData = await preRes.json();
        if (preData.blocked) {
          setErrorMsg(preData.reason);
          setSubmitting(false);
          return;
        }
        if (preData.warnings && preData.warnings.length > 0) {
          setConfirmDialogWarnings(preData.warnings);
          setSubmitting(false);
          return;
        }
      }

      const res = await fetch('/api/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '创建失败');
        setSubmitting(false);
        return;
      }
      onCreated(data);
    } catch {
      setErrorMsg('网络请求失败，请重试');
      setSubmitting(false);
    }
  };

  const currentCatObj = CATEGORIES.find(c => c.id === category);
  const specialTitle = currentCatObj?.special || '';
  const selectedClubGame = selectedGameId ? games.find(g => g.id === selectedGameId) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold">新建桌游牌桌</h2>
            <p className="text-xs text-slate-400">发起人：{currentUser.class_name} · {currentUser.name}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭新建窗口"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. Category */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">1. 选择桌游类型</label>
            <div className="grid grid-cols-4 gap-2">
              {CATEGORIES.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCategoryChange(c.id)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    category === c.id
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Date & Evening Time Slot */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">2. 选择日期（周几）</label>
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
              <label className="block text-xs font-bold text-slate-700 mb-2">开始时间段</label>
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
                        格式有效：{resolvedTimeState.startTime} 开局（预计至 {formatEndMinutes(resolvedTimeState.startMin + lockHours * 60)}）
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
          </div>

          {/* 3. Game Source */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">3. 桌游来源</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: '社内提供', desc: '联动社团库存', icon: Package },
                { id: '自备', desc: '成员自带实体', icon: Sparkles },
                { id: '待定', desc: '暂缺·征集提供', icon: AlertTriangle }
              ].map(s => {
                const Icon = s.icon;
                const active = gameSource === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSourceSwitch(s.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? s.id === '待定'
                          ? 'bg-amber-50 border-amber-500 text-amber-950'
                          : 'bg-indigo-50 border-indigo-600 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <Icon className="w-4 h-4 shrink-0" />
                      {s.id}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{s.desc}</div>
                  </button>
                );
              })}
            </div>

            {pendingAlertBanner && (
              <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">桌游来源待定警告</div>
                  <div className="mt-0.5 text-amber-800">
                    您选择了「待定」！如果开局前没有人提供这款桌游，该局可能无法正常进行（其他同学入座后也可点击“我来提供”补齐）。
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Game / Rule Details */}
          {category === '麻将' ? (
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">选择麻将规则（固定 4 人满员锁桌）</label>
                <span className="text-[11px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                  社内共 {mahjongConfig?.clubStock ?? 1} 副牌 · 先满4人者用牌
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MAHJONG_RULES.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setMahjongPreset(r)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      mahjongPreset === r
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {r === '其他' ? '其他（填空）' : r}
                  </button>
                ))}
              </div>
              {mahjongPreset === '其他' && (
                <input
                  type="text"
                  value={mahjongCustomRule}
                  onChange={e => setMahjongCustomRule(e.target.value)}
                  placeholder="请输入麻将规则（如：广东麻将、东北麻将、三人日麻等）"
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm"
                />
              )}
            </div>
          ) : category === '扑克' ? (
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-bold text-slate-800">选择或自定义扑克玩法与人数</label>
              <div className="grid grid-cols-3 gap-2">
                {POKER_PRESETS.map(p => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setPokerPreset(p.name);
                      setMaxPlayers(p.seats);
                      setCoverCandidates([]);
                      setCoverUrl('');
                      if (gameSource === '社内提供') {
                        const best = pickBestClubPoker(categoryClubGames, p.name, gameAvailabilityMap);
                        if (best) {
                          setSelectedGameId(best.id);
                          setLockHours(best.lock_hours);
                        }
                      }
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      pokerPreset === p.name
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {p.name === '自定义' ? '其他自定义' : `${p.name} (${p.seats}人)`}
                  </button>
                ))}
              </div>
              {pokerPreset === '自定义' && (
                <input
                  type="text"
                  value={pokerCustomName}
                  onChange={e => setPokerCustomName(e.target.value)}
                  placeholder="输入自定义扑克玩法名称（如：升级、双扣、大怪路子、干瞪眼...）"
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm"
                />
              )}

              {gameSource === '社内提供' && (
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">选择借用社内扑克物资</span>
                    <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                      社内共 {categoryClubGames.reduce((sum, g) => sum + (g.stock_count || 0), 0)} 副已入库
                    </span>
                  </div>
                  {categoryClubGames.length === 0 ? (
                    <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600">
                      社内暂无已入库扑克，请将上方来源切换为【自备】或【待定】。
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {categoryClubGames.map(g => {
                        const st = gameAvailabilityMap[g.id] || { peakUsed: 0 };
                        const disabled = Boolean(st.blockedReason);
                        const active = selectedGameId === g.id && !disabled;
                        const remain = Math.max(0, g.stock_count - (st.peakUsed || 0));
                        return (
                          <button
                            key={g.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setSelectedGameId(g.id);
                              setLockHours(g.lock_hours);
                            }}
                            className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                              disabled
                                ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed'
                                : active
                                ? 'bg-indigo-50 border-indigo-600 ring-1 ring-indigo-600 cursor-pointer'
                                : 'bg-white border-slate-200 hover:border-indigo-300 cursor-pointer'
                            }`}
                          >
                            <img
                              src={g.cover_url}
                              alt={g.name}
                              className="w-10 h-10 rounded-lg object-cover shrink-0 bg-slate-200"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 truncate">{g.name}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                当前可用 {remain}/{g.stock_count} 副 · 锁 {g.lock_hours}h
                              </div>
                              {st.blockedReason && (
                                <div className="text-[10px] font-bold text-rose-600 mt-0.5">{st.blockedReason}</div>
                              )}
                            </div>
                            {active && <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-4 pt-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-600" />
                  本桌座位人数：{maxPlayers} 人
                </label>
                <input
                  type="range"
                  min={2}
                  max={14}
                  value={maxPlayers}
                  onChange={e => setMaxPlayers(Number(e.target.value))}
                  className="w-44 accent-indigo-600"
                />
              </div>
            </div>
          ) : gameSource === '社内提供' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                4. 选择社内已入库桌游（共 {categoryClubGames.length} 款符合当前分类）
              </label>
              {categoryClubGames.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  该分类下暂无状态为「已入库」的社内物资。您可以将上方桌游来源切换为 <b>【自备】</b> 或 <b>【待定】</b>，或由社长在后台更新物资入库状态。
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {categoryClubGames.map(g => {
                    const st = gameAvailabilityMap[g.id] || {};
                    const disabled = Boolean(st.blockedReason);
                    const active = selectedGameId === g.id && !disabled;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectClubGame(g)}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                          disabled
                            ? 'bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed'
                            : active
                            ? 'bg-indigo-50 border-indigo-600 ring-1 ring-indigo-600 cursor-pointer'
                            : 'bg-white border-slate-200 hover:border-indigo-300 cursor-pointer'
                        }`}
                      >
                        <img
                          src={g.cover_url}
                          alt={g.name}
                          className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-200"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate">{g.name}</div>
                          {g.tagline && (
                            <div className="text-[10px] text-amber-800 font-medium truncate mt-0.5">
                              ✨ {g.tagline}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {Math.max(2, g.min_players)}-{g.max_players}人 · 锁{g.lock_hours}h ({g.duration_text})
                          </div>
                          {st.blockedReason && (
                            <div className="text-[10px] font-bold text-rose-600 mt-0.5">{st.blockedReason}</div>
                          )}
                          {st.sameDayHint && (
                            <div className="text-[10px] font-semibold text-amber-700 mt-0.5">{st.sameDayHint}</div>
                          )}
                        </div>
                        {active && <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedClubGame && selectedClubGame.max_players > Math.max(2, selectedClubGame.min_players) && (
                <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-700">
                    本桌摆设座位数：{maxPlayers} 座（支持 {Math.max(2, selectedClubGame.min_players)}~{selectedClubGame.max_players} 人）
                  </span>
                  <input
                    type="range"
                    min={Math.max(2, selectedClubGame.min_players)}
                    max={selectedClubGame.max_players}
                    value={maxPlayers}
                    onChange={e => setMaxPlayers(Number(e.target.value))}
                    className="w-36 accent-indigo-600"
                  />
                </div>
              )}
            </div>
          ) : (
            /* 自备 or 待定 custom game input + online cover search */
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-bold text-slate-800">
                4. 填写桌游 / 剧本 / 模组名称
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  list="catalog-game-suggestions"
                  value={customGameName}
                  onChange={e => handleCustomGameNameChange(e.target.value)}
                  placeholder="如：方舟动物园、染·暗流涌动、CoC毒汤模组..."
                  className="flex-1 px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm"
                />
                <button
                  type="button"
                  onClick={handleSearchCovers}
                  disabled={searchingCover}
                  className="px-3 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {searchingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  搜封面图
                </button>
              </div>
              <datalist id="catalog-game-suggestions">
                {games.map(g => (
                  <option key={g.id} value={g.name} />
                ))}
              </datalist>

              {coverCandidates.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1.5">点击选择一张最匹配的桌游封面：</div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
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

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">本桌座位人数：{maxPlayers} 人</label>
                  <input
                    type="range"
                    min={2}
                    max={18}
                    value={maxPlayers}
                    onChange={e => setMaxPlayers(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">预计时长：{lockHours} 小时</label>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    value={lockHours}
                    onChange={e => setLockHours(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>

              {gameSource === '自备' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">桌游提供人</label>
                  <input
                    type="text"
                    value={sourceProvider}
                    onChange={e => setSourceProvider(e.target.value)}
                    placeholder="默认填写您的姓名"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* 5. Special Role Assignment */}
          {specialTitle && (
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-500" />
                专属角色设置（{category} - {specialTitle}）
              </label>
              {category === '德美毛' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'player_and_special', title: '我上桌兼任讲规人', sub: '占 1 个玩家座位' },
                    { id: 'player', title: '我上桌玩·招募讲规', sub: '占 1 座，讲规留空' },
                    { id: 'special_only', title: '我仅场外纯讲规', sub: '不上桌占座（如社长指导）' }
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreatorMode(opt.id)}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        creatorMode === opt.id
                          ? 'bg-amber-50 border-amber-500 text-amber-950'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { id: 'player', title: `我是玩家，招募${specialTitle}`, sub: `我占 1 个玩家座，${specialTitle}虚位以待` },
                    { id: 'special_only', title: `我担任${specialTitle}（独立主持位）`, sub: '不占玩家座位，招募全部玩家' }
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreatorMode(opt.id)}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        creatorMode === opt.id
                          ? 'bg-amber-50 border-amber-500 text-amber-950'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. Tagline & Notes */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                本桌推荐语 / 安利标语（显示在牌桌上吸引同学上车，可修改）
              </label>
              <input
                type="text"
                maxLength={100}
                value={tagline}
                onChange={e => {
                  setIsTaglineManual(true);
                  setTagline(e.target.value);
                }}
                placeholder="选填，如：新手友好包教包会 / 三缺一速来！"
                className="w-full px-3.5 py-2 bg-amber-50/50 border border-amber-200 rounded-xl text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">备注说明（选填）</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="如：活动室203集合 / 剧本简介..."
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>
        </div>

        {/* Footer Submit */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3 shrink-0 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-bold cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(false)}
            className="flex-1 py-3 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            立即开桌
          </button>
        </div>

        {/* Warning Confirmation Overlay */}
        {confirmDialogWarnings && (
          <div className="absolute inset-0 bg-slate-950/65 flex items-center justify-center p-5 z-20">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-amber-600 font-bold text-base">
                <AlertTriangle className="w-5 h-5" />
                开桌前请确认以下提醒
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-700">
                {confirmDialogWarnings.map((w, i) => (
                  <li key={i} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 leading-relaxed">
                    {w}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmDialogWarnings(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  返回修改
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDialogWarnings(null);
                    handleSubmit(true);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                >
                  我已知晓，确认开桌
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
