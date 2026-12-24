import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Calendar,
  UserCheck,
  LogIn,
  MessageSquare,
  Package,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  GitBranch,
  Compass
} from 'lucide-react';
import LoginModal from './components/LoginModal';
import TableCard from './components/TableCard';
import CreateTableModal from './components/CreateTableModal';
import AdminModal from './components/AdminModal';
import ForumSection from './components/ForumSection';
import MiaomiaoEntry from './components/MiaomiaoEntry';
import InventoryModal from './components/InventoryModal';
import ShareTableModal, { computeTableShareVersion } from './components/ShareTableModal';
import RescheduleModal from './components/RescheduleModal';
import ThursdayGuideModal, { THURSDAY_GUIDE_DATE } from './components/ThursdayGuideModal';
import {
  getWeekDays,
  addDays,
  parseYMD,
  getTableStartMin,
  getTableEndMin,
  getTableStartLabel
} from './utils/dateUtils';

const CATEGORY_FILTERS = [
  { id: 'ALL', label: '全部类别' },
  { id: 'MINE', label: '我报名的' },
  { id: '德美毛', label: '德美毛' },
  { id: '麻将', label: '麻将' },
  { id: '扑克', label: '扑克' },
  { id: '狼人杀', label: '狼人杀' },
  { id: '血染钟楼', label: '血染钟楼' },
  { id: '身份类', label: '其他身份' },
  { id: '跑团', label: '跑团' },
  { id: '剧本杀', label: '剧本杀' }
];

const INITIAL_URL_PARAMS = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const INITIAL_URL_TABLE_ID = /^\d+$/.test(INITIAL_URL_PARAMS.get('table') || '')
  ? Number(INITIAL_URL_PARAMS.get('table'))
  : null;
const INITIAL_URL_VER = INITIAL_URL_PARAMS.get('v') || '';

function isMobileShareEnv() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua)) return true;
  return typeof window !== 'undefined' && window.innerWidth < 640;
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [serverDate, setServerDate] = useState('');
  const [currentMonday, setCurrentMonday] = useState('');
  const [selectedWeek, setSelectedWeek] = useState('');
  const [members, setMembers] = useState([]);
  const [games, setGames] = useState([]);
  const [mahjongConfig, setMahjongConfig] = useState({ clubStock: 1, lockHours: 2 });
  const [tables, setTables] = useState([]);

  // User & Admin session
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const raw = localStorage.getItem('bgclub_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem('bgclub_admin_token') || '');

  // Modals
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createInitialGame, setCreateInitialGame] = useState(null);
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [shareModalState, setShareModalState] = useState(null); // { table, justCreated }
  const [rescheduleTable, setRescheduleTable] = useState(null);
  const [guideModalTab, setGuideModalTab] = useState(null); // null | 'tree' | 'quiz'
  const [highlightTableId, setHighlightTableId] = useState(() => {
    const tParam = new URLSearchParams(window.location.search).get('table');
    return tParam && /^\d+$/.test(tParam) ? Number(tParam) : null;
  });
  const [pendingScrollTableId, setPendingScrollTableId] = useState(() => {
    const tParam = new URLSearchParams(window.location.search).get('table');
    return tParam && /^\d+$/.test(tParam) ? Number(tParam) : null;
  });
  const [confirmPrompt, setConfirmPrompt] = useState(null);
  const [bannerToast, setBannerToast] = useState(null);

  // Filters & Forum State
  const [dayFilter, setDayFilter] = useState('ALL'); // 'ALL' or 'YYYY-MM-DD'
  const [catFilter, setCatFilter] = useState('ALL');
  const [forumSort, setForumSort] = useState('reply'); // Default: 'reply' (最新回帖靠前)
  const [forumPosts, setForumPosts] = useState([]);

  const notify = (msg, type = 'info') => {
    setBannerToast({ msg, type });
    setTimeout(() => setBannerToast(null), 4000);
  };

  const fetchForum = useCallback(async (sortArg) => {
    try {
      const s = sortArg || forumSort || 'reply';
      const res = await fetch(`/api/forum?sort=${encodeURIComponent(s)}`);
      if (!res.ok) return;
      const data = await res.json();
      setForumPosts(data.posts || []);
    } catch (err) {
      console.error('Forum fetch error:', err);
    }
  }, [forumSort]);

  const fetchBootstrap = useCallback(async (weekArg, tableIdArg) => {
    try {
      const params = new URLSearchParams();
      if (weekArg) params.set('week', weekArg);
      if (tableIdArg) params.set('table', String(tableIdArg));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/bootstrap${qs}`);
      const data = await res.json();
      setServerDate(data.serverDate);
      setCurrentMonday(data.currentMonday);
      setSelectedWeek(data.selectedWeek);
      setMembers(data.members || []);
      setGames(data.games || []);
      setMahjongConfig(data.mahjongConfig || { clubStock: 1, lockHours: 2 });
      setTables(data.tables || []);

      // Sync stored user silently (do NOT force login modal on page entry)
      setCurrentUser(prev => {
        if (!prev) return null;
        const matched = (data.members || []).find(
          m => m.id === prev.id || (m.name === prev.name && m.class_name === prev.class_name)
        );
        if (!matched) {
          localStorage.removeItem('bgclub_user');
          return null;
        }
        localStorage.setItem('bgclub_user', JSON.stringify(matched));
        return matched;
      });
      return data;
    } catch (err) {
      console.error('Bootstrap error:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBootstrap(selectedWeek || undefined, !selectedWeek && pendingScrollTableId ? pendingScrollTableId : undefined);
  }, [selectedWeek, fetchBootstrap]);

  const handleTriggerShare = useCallback((table, justCreated = false) => {
    if (!table) return;
    if (isMobileShareEnv()) {
      const ver = computeTableShareVersion(table);
      if (INITIAL_URL_TABLE_ID !== table.id || INITIAL_URL_VER !== ver) {
        try {
          sessionStorage.setItem(
            'bgclub_pending_share_modal',
            JSON.stringify({ tableId: table.id, justCreated })
          );
        } catch {}
        window.location.assign(`/?table=${table.id}&v=${ver}`);
        return;
      }
    }
    setShareModalState({ table, justCreated });
  }, []);

  // Smooth scroll & highlight (or auto-open share overlay after fresh SSR navigation) when arriving at ?table=<id>
  useEffect(() => {
    if (!pendingScrollTableId || loading || tables.length === 0) return;
    const found = tables.find(t => t.id === pendingScrollTableId);
    let openedShareGuide = false;
    try {
      const rawPending = sessionStorage.getItem('bgclub_pending_share_modal');
      if (rawPending) {
        sessionStorage.removeItem('bgclub_pending_share_modal');
        const parsed = JSON.parse(rawPending);
        if (found && Number(parsed.tableId) === found.id) {
          openedShareGuide = true;
          setShareModalState({ table: found, justCreated: Boolean(parsed.justCreated) });
        }
      }
    } catch {}

    if (found) {
      setDayFilter('ALL');
      setCatFilter('ALL');
      setTimeout(() => {
        const el = document.getElementById(`table-card-${found.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
      if (!openedShareGuide) {
        notify(`已为您定位到《${found.game_name}》，点击空座即可上车！`, 'success');
      }
      setTimeout(() => setHighlightTableId(null), 8000);
    }
    setPendingScrollTableId(null);
  }, [pendingScrollTableId, loading, tables]);

  useEffect(() => {
    fetchForum(forumSort);
  }, [forumSort, fetchForum]);

  // SSE Live Updates + Wakeup Refresh
  useEffect(() => {
    const es = new EventSource('/api/events');
    const reloadTables = () => fetchBootstrap(selectedWeek || undefined);
    const reloadForum = () => fetchForum(forumSort);
    es.addEventListener('tables_updated', reloadTables);
    es.addEventListener('catalog_updated', reloadTables);
    es.addEventListener('forum_updated', reloadForum);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        reloadTables();
        reloadForum();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      es.close();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [selectedWeek, forumSort, fetchBootstrap, fetchForum]);

  const weekDays = useMemo(() => {
    if (!selectedWeek) return [];
    return getWeekDays(selectedWeek);
  }, [selectedWeek]);

  const weekRangeLabel = useMemo(() => {
    if (!selectedWeek) return '';
    const startDt = parseYMD(selectedWeek);
    const endDt = parseYMD(addDays(selectedWeek, 6));
    const prefix =
      selectedWeek === currentMonday
        ? '本周'
        : selectedWeek === addDays(currentMonday, 7)
        ? '下周'
        : selectedWeek < currentMonday
        ? '往期'
        : '远期';
    return `${prefix} · ${startDt.getMonth() + 1}.${String(startDt.getDate()).padStart(2, '0')} - ${endDt.getMonth() + 1}.${String(endDt.getDate()).padStart(2, '0')}`;
  }, [selectedWeek, currentMonday]);

  const sortedTables = useMemo(() => {
    const now = new Date();
    const bjNow = new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60000);
    return tables
      .map(t => {
        const [y, m, d] = String(t.play_date || '').split('-').map(Number);
        const endMin = getTableEndMin(t);
        const clientTimeEnded = y ? bjNow.getTime() >= new Date(y, m - 1, d, 0, endMin, 0).getTime() : false;
        const timeEnded = Boolean(t.time_ended) || clientTimeEnded;
        const isEnded = Boolean(t.is_ended) || timeEnded || t.status === 'closed';
        return { ...t, time_ended: timeEnded, is_ended: isEnded };
      })
      .sort((a, b) => {
        if (a.is_ended !== b.is_ended) return a.is_ended ? 1 : -1;
        if (a.play_date !== b.play_date) return a.play_date.localeCompare(b.play_date);
        if (getTableStartMin(a) !== getTableStartMin(b)) return getTableStartMin(a) - getTableStartMin(b);
        return a.id - b.id;
      });
  }, [tables]);

  const filteredTables = useMemo(() => {
    return sortedTables.filter(t => {
      if (dayFilter !== 'ALL' && t.play_date !== dayFilter) return false;
      if (catFilter === 'MINE') {
        if (!currentUser) return false;
        const inSeat = (t.players || []).some(p => p.member_id === currentUser.id);
        const inSpecial = t.special_role_member_id === currentUser.id;
        return inSeat || inSpecial;
      }
      if (catFilter !== 'ALL' && t.category !== catFilter) return false;
      return true;
    });
  }, [sortedTables, dayFilter, catFilter, currentUser]);

  const thuActiveCount = useMemo(
    () => sortedTables.filter(t => t.play_date === THURSDAY_GUIDE_DATE && t.status !== 'closed' && !t.is_ended).length,
    [sortedTables]
  );

  const handleLocateFromGuide = useCallback(table => {
    setGuideModalTab(null);
    if (!table) return;
    setCatFilter('ALL');
    if (dayFilter !== 'ALL' && dayFilter !== table.play_date) {
      setDayFilter(table.play_date);
    }
    setHighlightTableId(table.id);
    setTimeout(() => {
      const el = document.getElementById(`table-card-${table.id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    notify(`已为您定位到《${table.game_name}》，点击空座即可上车！`, 'success');
    setTimeout(() => setHighlightTableId(null), 7000);
  }, [dayFilter]);

  const activeFilteredTables = useMemo(
    () => filteredTables.filter(t => !t.is_ended),
    [filteredTables]
  );
  const endedFilteredTables = useMemo(
    () => filteredTables.filter(t => t.is_ended),
    [filteredTables]
  );

  const dayCounts = useMemo(() => {
    const counts = {};
    for (const t of sortedTables) {
      if (t.status !== 'closed') {
        if (!counts[t.play_date]) counts[t.play_date] = { total: 0, active: 0 };
        counts[t.play_date].total += 1;
        if (!t.is_ended) counts[t.play_date].active += 1;
      }
    }
    return counts;
  }, [sortedTables]);

  const ensureLoggedIn = () => {
    if (!currentUser) {
      notify('请先在右上角选择「班级 - 姓名」完成登录', 'info');
      setShowLoginModal(true);
      return false;
    }
    return true;
  };

  const handleJoin = async (table, forceConfirm = false) => {
    if (!ensureLoggedIn()) return;
    try {
      const res = await fetch(`/api/tables/${table.id}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: currentUser.id, forceConfirm })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '加入失败', 'error');
        return;
      }
      if (data.needConfirm) {
        setConfirmPrompt({
          title: '同日多桌报名提醒',
          message: data.warning,
          onConfirm: () => {
            setConfirmPrompt(null);
            handleJoin(table, true);
          }
        });
        return;
      }
      if (data.lockedNow) {
        notify(
          `🀄 麻将桌已满 4 人自动锁桌！${data.autoClosedCount > 0 ? `同时间另外 ${data.autoClosedCount} 桌竞争麻将已自动关闭。` : ''}`,
          'success'
        );
      } else {
        notify(`已入座《${table.game_name}》`, 'success');
      }
      fetchBootstrap(selectedWeek);
    } catch {
      notify('网络请求异常', 'error');
    }
  };

  const handleLeave = async table => {
    if (!ensureLoggedIn()) return;
    try {
      const res = await fetch(`/api/tables/${table.id}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: currentUser.id })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '退出失败', 'error');
        return;
      }
      notify(`已取消《${table.game_name}》报名`, 'info');
      fetchBootstrap(selectedWeek);
    } catch {
      notify('网络异常', 'error');
    }
  };

  const handleSpecialRole = async (table, opts, forceConfirm = false) => {
    if (!ensureLoggedIn()) return;
    try {
      const res = await fetch(`/api/tables/${table.id}/special-role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentUser.id,
          action: opts.action,
          seated: opts.seated,
          forceConfirm
        })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '操作失败', 'error');
        return;
      }
      if (data.needConfirm) {
        setConfirmPrompt({
          title: '同日多桌时间提醒',
          message: data.warning,
          onConfirm: () => {
            setConfirmPrompt(null);
            handleSpecialRole(table, opts, true);
          }
        });
        return;
      }
      notify(opts.action === 'leave' ? `已卸任${table.special_role_title}` : `已认领【${table.special_role_title}】`, 'success');
      fetchBootstrap(selectedWeek);
    } catch {
      notify('网络异常', 'error');
    }
  };

  const handleProvideGame = async table => {
    if (!ensureLoggedIn()) return;
    setConfirmPrompt({
      title: '确认提供桌游实体',
      message: `确定由您（${currentUser.name}）为本桌提供《${table.game_name}》吗？确认后牌桌状态将更新为【玩家自备】。`,
      onConfirm: async () => {
        setConfirmPrompt(null);
        const res = await fetch(`/api/tables/${table.id}/provide-game`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: currentUser.id })
        });
        if (res.ok) {
          notify('感谢提供桌游！状态已更新为自备', 'success');
          fetchBootstrap(selectedWeek);
        }
      }
    });
  };

  const handleCancelTable = async table => {
    if (!ensureLoggedIn()) return;
    setConfirmPrompt({
      title: '解散牌桌确认',
      message: `确定解散您创建的《${table.game_name}》（${getTableStartLabel(table)}）吗？`,
      onConfirm: async () => {
        setConfirmPrompt(null);
        const res = await fetch(`/api/tables/${table.id}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: currentUser.id })
        });
        const data = await res.json();
        if (!res.ok) {
          notify(data.error || '解散失败', 'error');
          return;
        }
        notify('牌桌已解散', 'info');
        fetchBootstrap(selectedWeek);
      }
    });
  };

  const handleAdminAction = async (tableId, payload) => {
    try {
      const res = await fetch(`/api/admin/tables/${tableId}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': adminToken
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.status === 401) {
        setAdminToken('');
        localStorage.removeItem('bgclub_admin_token');
        notify('社长管理会话已过期，请重新登录', 'error');
        return;
      }
      if (!res.ok) {
        notify(data.error || '管理操作失败', 'error');
        return;
      }
      fetchBootstrap(selectedWeek);
    } catch {
      notify('网络异常', 'error');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 pb-24">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[13px] sm:text-base font-extrabold tracking-tight truncate">
                <span className="sm:hidden">国培桌游社</span>
                <span className="hidden sm:inline">国培桌游社 · 游戏组局大厅</span>
              </h1>
              <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                已入库 {games.filter(g => g.is_available).length} 款<span className="hidden sm:inline">桌游 · 麻将牌 {mahjongConfig.clubStock} 副</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              onClick={() => setShowInventoryModal(true)}
              title="桌游库"
              aria-label="桌游库"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">桌游库</span>
              <span className="hidden md:inline text-[10px] px-1.5 rounded-full bg-emerald-600/40 text-emerald-200">
                {games.filter(g => g.is_available).length}
              </span>
            </button>

            <a
              href="#club-forum"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="hidden sm:inline">交流区</span>
              {forumPosts.length > 0 && (
                <span className="text-[10px] px-1.5 rounded-full bg-indigo-600 text-white font-extrabold">
                  {forumPosts.length}
                </span>
              )}
            </a>

            <button
              onClick={() => setShowLoginModal(true)}
              className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer max-w-[125px] sm:max-w-[165px] transition-colors ${
                currentUser
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white shadow-xs'
              }`}
            >
              {currentUser ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{currentUser.name}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>登录</span>
                </>
              )}
            </button>

            <MiaomiaoEntry members={members} currentUser={currentUser} ensureLoggedIn={ensureLoggedIn} />

            <button
              onClick={() => setShowAdminModal(true)}
              title="社长管理后台"
              aria-label="社长管理后台"
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                adminToken
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="hidden sm:inline">{adminToken ? '管理中' : '社长管理'}</span>
            </button>
          </div>
        </div>

        {/* Week Selector Bar */}
        <div className="bg-slate-800/90 border-t border-slate-700/80">
          <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-2 flex items-center justify-between gap-2">
            <button
              onClick={() => {
                setDayFilter('ALL');
                setSelectedWeek(addDays(selectedWeek, -7));
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              上一周
            </button>

            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-xs sm:text-sm font-bold text-white">{weekRangeLabel}</span>
              {selectedWeek !== currentMonday && currentMonday && (
                <button
                  onClick={() => {
                    setDayFilter('ALL');
                    setSelectedWeek(currentMonday);
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600 text-[11px] font-bold text-white cursor-pointer"
                >
                  回本周
                </button>
              )}
            </div>

            <button
              onClick={() => {
                setDayFilter('ALL');
                setSelectedWeek(addDays(selectedWeek, 7));
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              下一周
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Day-of-Week + Category Filter Strips */}
        <div className="bg-white text-slate-800 border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 space-y-2">
            {/* Day Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setDayFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                  dayFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                整周全部 ({tables.length})
              </button>
              {weekDays.map(d => {
                const stat = dayCounts[d.ymd] || { total: 0, active: 0 };
                const count = stat.total;
                const hasActive = stat.active > 0;
                const active = dayFilter === d.ymd;
                const isToday = d.ymd === serverDate;
                return (
                  <button
                    key={d.ymd}
                    onClick={() => setDayFilter(active ? 'ALL' : d.ymd)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : isToday
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <span>{d.weekdayLabel}</span>
                    <span className={`text-[11px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>{d.mmdd}</span>
                    {count > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                          active
                            ? 'bg-emerald-500 text-white'
                            : hasActive
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-400 text-white'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Category Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {CATEGORY_FILTERS.map(c => {
                const active = catFilter === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setCatFilter(active && c.id !== 'ALL' ? 'ALL' : c.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {bannerToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl text-xs sm:text-sm font-bold text-white flex items-center justify-center text-center ${
              bannerToast.type === 'error'
                ? 'bg-rose-600'
                : bannerToast.type === 'success'
                ? 'bg-emerald-600'
                : 'bg-slate-900'
            }`}
          >
            {bannerToast.msg}
          </div>
        </div>
      )}

      {/* Main Hall Table Grid */}
      <main className="max-w-6xl w-full mx-auto px-3.5 sm:px-6 pt-5 flex-1">
        {!loading && thuActiveCount > 0 && (dayFilter === 'ALL' || dayFilter === THURSDAY_GUIDE_DATE) && (
          <div className="mb-5 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/30 p-3.5 sm:p-4 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <GitBranch className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm sm:text-base font-extrabold text-white">
                    周四 (12.10) 选桌指南 · 决策树状图
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    含周四全部 {thuActiveCount} 桌
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  不知道玩哪桌？按「是否喜欢…」选 3~4 步，直达最合你胃口的桌游！
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuideModalTab('tree')}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                查看树状图
              </button>
              <button
                type="button"
                onClick={() => setGuideModalTab('quiz')}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                问答快选
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-slate-400 text-sm flex flex-col items-center gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
            正在连接游戏大厅...
          </div>
        ) : filteredTables.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-10 sm:p-14 text-center max-w-lg mx-auto my-6 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-slate-900">当前筛选下还没有牌桌</h2>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              点击下方「新建牌桌」发起本周第一局德美毛、麻将、扑克、血染或跑团吧！
            </p>
            <button
              onClick={() => {
                if (ensureLoggedIn()) setShowCreateModal(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              立即新建牌桌
            </button>
          </div>
        ) : (
          <div className="space-y-7">
            {activeFilteredTables.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
                {activeFilteredTables.map(table => (
                  <TableCard
                    key={table.id}
                    table={table}
                    currentUser={currentUser}
                    isAdmin={Boolean(adminToken)}
                    isHighlighted={highlightTableId === table.id}
                    members={members}
                    onJoin={t => handleJoin(t, false)}
                    onLeave={handleLeave}
                    onSpecialRole={handleSpecialRole}
                    onProvideGame={handleProvideGame}
                    onCancelTable={handleCancelTable}
                    onReschedule={t => setRescheduleTable(t)}
                    onShare={t => handleTriggerShare(t, false)}
                    onAdminAction={handleAdminAction}
                  />
                ))}
              </div>
            )}

            {endedFilteredTables.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-3 pt-1">
                  <div className="h-px bg-slate-200 flex-1" />
                  <span className="text-xs font-bold text-slate-500 bg-slate-200/70 px-3 py-1 rounded-full">
                    已结束 / 已关闭场次（{endedFilteredTables.length} 桌）
                  </span>
                  <div className="h-px bg-slate-200 flex-1" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
                  {endedFilteredTables.map(table => (
                    <TableCard
                      key={table.id}
                      table={table}
                      currentUser={currentUser}
                      isAdmin={Boolean(adminToken)}
                      members={members}
                      onJoin={t => handleJoin(t, false)}
                      onLeave={handleLeave}
                      onSpecialRole={handleSpecialRole}
                      onProvideGame={handleProvideGame}
                      onCancelTable={handleCancelTable}
                      onAdminAction={handleAdminAction}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Club Forum Section directly below all tables */}
        {!loading && (
          <ForumSection
            posts={forumPosts}
            sortMode={forumSort}
            onChangeSort={nextSort => setForumSort(nextSort)}
            currentUser={currentUser}
            adminToken={adminToken}
            ensureLoggedIn={ensureLoggedIn}
            onRefreshForum={() => fetchForum(forumSort)}
            notify={notify}
          />
        )}
      </main>

      {/* Bottom Floating Create Table & Inventory Action Bar */}
      <div className="fixed bottom-4 inset-x-0 z-20 px-4 pointer-events-none pb-safe">
        <div className="max-w-md mx-auto flex items-center justify-center gap-2.5">
          <button
            onClick={() => setShowInventoryModal(true)}
            className="pointer-events-auto py-3.5 px-4 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 font-extrabold text-xs sm:text-sm shadow-xl border border-slate-200 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Package className="w-4 h-4 text-emerald-600" />
            桌游库存
          </button>
          <button
            onClick={() => {
              if (ensureLoggedIn()) {
                setCreateInitialGame(null);
                setShowCreateModal(true);
              }
            }}
            className="pointer-events-auto flex-1 py-3.5 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white font-extrabold text-xs sm:text-sm shadow-xl border border-slate-700 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-5 h-5 text-emerald-400" />
            新建牌桌 · 发起组局
          </button>
        </div>
      </div>

      {/* Modals */}
      {showInventoryModal && (
        <InventoryModal
          games={games}
          currentUser={currentUser}
          isAdmin={Boolean(adminToken)}
          ensureLoggedIn={ensureLoggedIn}
          onOpenCreateWithGame={g => {
            setShowInventoryModal(false);
            if (ensureLoggedIn()) {
              setCreateInitialGame(g);
              setShowCreateModal(true);
            }
          }}
          onRefresh={() => fetchBootstrap(selectedWeek)}
          notify={notify}
          onClose={() => setShowInventoryModal(false)}
        />
      )}
      {showLoginModal && (
        <LoginModal
          members={members}
          currentUser={currentUser}
          onSelectUser={(m, meta) => {
            setCurrentUser(m);
            localStorage.setItem('bgclub_user', JSON.stringify(m));
            setShowLoginModal(false);
            if (meta?.isNewGuest) {
              fetchBootstrap(selectedWeek);
              notify(`已注册游客并登录：${m.class_name} · ${m.name}`, 'success');
            } else {
              notify(`欢迎回来，${m.class_name} · ${m.name}`, 'success');
            }
          }}
          onLogout={() => {
            setCurrentUser(null);
            localStorage.removeItem('bgclub_user');
            setShowLoginModal(false);
            notify('已退出登录，当前为游客浏览模式', 'info');
          }}
          onClose={() => setShowLoginModal(false)}
        />
      )}

      {showCreateModal && currentUser && (
        <CreateTableModal
          selectedWeek={selectedWeek}
          serverDate={serverDate}
          currentUser={currentUser}
          games={games}
          existingTables={tables}
          mahjongConfig={mahjongConfig}
          initialGame={createInitialGame}
          onClose={() => {
            setShowCreateModal(false);
            setCreateInitialGame(null);
          }}
          onCreated={async data => {
            setShowCreateModal(false);
            setCreateInitialGame(null);
            const targetWeek = data.weekKey || selectedWeek;
            if (targetWeek && targetWeek !== selectedWeek) {
              setSelectedWeek(targetWeek);
            }
            const fresh = await fetchBootstrap(targetWeek);
            const created = fresh?.tables?.find(t => t.id === data.tableId);
            if (created) {
              handleTriggerShare(created, true);
            } else {
              notify('牌桌创建成功，快喊同学们来入座吧！', 'success');
            }
          }}
        />
      )}

      {shareModalState && (
        <ShareTableModal
          table={tables.find(t => t.id === shareModalState.table.id) || shareModalState.table}
          justCreated={shareModalState.justCreated}
          notify={notify}
          onClose={() => setShareModalState(null)}
        />
      )}

      {rescheduleTable && (
        <RescheduleModal
          table={tables.find(t => t.id === rescheduleTable.id) || rescheduleTable}
          currentUser={currentUser}
          adminToken={adminToken}
          onClose={() => setRescheduleTable(null)}
          onSaved={async resData => {
            setRescheduleTable(null);
            const targetWeek = resData.weekKey || selectedWeek;
            if (targetWeek && targetWeek !== selectedWeek) {
              setSelectedWeek(targetWeek);
            } else {
              await fetchBootstrap(selectedWeek);
            }
            notify(
              `已保存《${resData.gameName || '活动'}》（上限 ${resData.maxPlayers} 人 · ${resData.playDate.slice(5)} ${resData.startTime}）`,
              'success'
            );
          }}
        />
      )}

      {guideModalTab && (
        <ThursdayGuideModal
          tables={sortedTables}
          currentUser={currentUser}
          initialTab={guideModalTab}
          onLocateTable={handleLocateFromGuide}
          onJoinTable={t => handleJoin(t, false)}
          onClose={() => setGuideModalTab(null)}
          notify={notify}
        />
      )}

      {showAdminModal && (
        <AdminModal
          adminToken={adminToken}
          onLoginSuccess={tok => {
            setAdminToken(tok);
            localStorage.setItem('bgclub_admin_token', tok);
          }}
          onLogoutAdmin={() => {
            setAdminToken('');
            localStorage.removeItem('bgclub_admin_token');
          }}
          members={members}
          games={games}
          mahjongConfig={mahjongConfig}
          onRefresh={() => fetchBootstrap(selectedWeek)}
          onClose={() => setShowAdminModal(false)}
        />
      )}

      {confirmPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-600 font-bold text-base">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{confirmPrompt.title}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {confirmPrompt.message}
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={() => setConfirmPrompt(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={confirmPrompt.onConfirm}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                确定继续
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
