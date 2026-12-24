import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Monitor,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  ADMIN_TOKEN_KEY,
  PLAYER_NAME_KEY,
  PLAYER_TOKEN_KEY,
  quizAdminApi,
  quizApi
} from './quizApi';
import StudentArena from './StudentArena';
import HostStage from './HostStage';
import PracticeMode from './PracticeMode';
import QuizAdminPanel from './QuizAdminPanel';
import './quiz.css';

export default function QuizHub({ currentUser, adminToken: parentAdminToken, onAdminTokenChange, onClose }) {
  const [tab, setTab] = useState('live'); // 'live' | 'practice' | 'admin' | 'host'
  const [adminToken, setAdminToken] = useState(
    () => parentAdminToken || localStorage.getItem(ADMIN_TOKEN_KEY) || ''
  );
  const [banks, setBanks] = useState([]);
  const [history, setHistory] = useState([]);
  const [liveState, setLiveState] = useState({ phase: 'idle', matchId: '', playerCount: 0 });
  const [connected, setConnected] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [player, setPlayer] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PLAYER_TOKEN_KEY) || 'null');
      return saved || null;
    } catch {
      return null;
    }
  });

  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    if (parentAdminToken !== undefined && parentAdminToken !== adminToken) {
      setAdminToken(parentAdminToken);
    }
  }, [parentAdminToken]);

  const handleAdminTokenUpdate = useCallback(tok => {
    setAdminToken(tok);
    if (tok) localStorage.setItem(ADMIN_TOKEN_KEY, tok);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
    onAdminTokenChange?.(tok);
  }, [onAdminTokenChange]);

  const fetchBanksAndHistory = useCallback(async () => {
    try {
      const [bRes, hRes] = await Promise.all([
        quizApi('banks', { adminToken }),
        quizApi('history')
      ]);
      setBanks(bRes.banks || []);
      setHistory(hRes.matches || []);
      if (adminToken && !bRes.isAdmin) {
        // Admin token expired on server
        handleAdminTokenUpdate('');
      }
    } catch {}
  }, [adminToken, handleAdminTokenUpdate]);

  useEffect(() => {
    fetchBanksAndHistory();
  }, [fetchBanksAndHistory]);

  const applyLiveSnapshot = useCallback(snap => {
    if (!snap) return;
    if (snap.serverNowMs) {
      setClockOffsetMs(snap.serverNowMs - Date.now());
    }
    setLiveState(snap);
  }, []);

  // Real-time SSE connection for live quiz arena (inline push, zero thundering-herd polling!)
  useEffect(() => {
    const token = playerRef.current?.token || '';
    const qs = token ? `?playerToken=${encodeURIComponent(token)}` : '';
    const es = new EventSource(`/api/quiz/live/events${qs}`);

    es.onopen = () => setConnected(true);
    es.onerror = () => {
      setConnected(false);
      quizApi('live/state', { playerToken: playerRef.current?.token || '', adminToken })
        .then(applyLiveSnapshot)
        .catch(() => {});
    };

    es.addEventListener('state', e => {
      try {
        applyLiveSnapshot(JSON.parse(e.data));
      } catch {}
    });

    es.addEventListener('progress', e => {
      try {
        const p = JSON.parse(e.data);
        setLiveState(prev =>
          prev.matchId === p.matchId
            ? { ...prev, answeredCount: p.answeredCount, playerCount: p.playerCount }
            : prev
        );
      } catch {}
    });

    es.addEventListener('lobby_players', e => {
      try {
        const p = JSON.parse(e.data);
        setLiveState(prev =>
          prev.matchId === p.matchId
            ? { ...prev, playerCount: p.playerCount, players: p.players }
            : prev
        );
      } catch {}
    });

    es.addEventListener('banks_updated', () => {
      fetchBanksAndHistory();
    });

    return () => {
      es.close();
      setConnected(false);
    };
  }, [adminToken, applyLiveSnapshot, fetchBanksAndHistory]);

  // Student join
  async function handleJoin(name) {
    setBusy(true);
    setError('');
    try {
      const sameMatchToken =
        player?.matchId === liveState.matchId ? player.token : '';
      const res = await quizApi('live/join', {
        method: 'POST',
        body: { name, playerToken: sameMatchToken }
      });
      const nextPlayer = {
        id: res.playerId,
        token: res.playerToken,
        name: res.name,
        color: res.color,
        matchId: res.state.matchId
      };
      setPlayer(nextPlayer);
      localStorage.setItem(PLAYER_TOKEN_KEY, JSON.stringify(nextPlayer));
      localStorage.setItem(PLAYER_NAME_KEY, res.name);
      applyLiveSnapshot(res.state);
    } catch (e) {
      setError(e.message || '加入失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  // Student submit answer
  async function handleSubmitAnswer(questionIndex, choices) {
    if (!player?.token) return false;
    setBusy(true);
    setError('');
    try {
      await quizApi('live/answer', {
        method: 'POST',
        playerToken: player.token,
        body: { playerToken: player.token, questionIndex, choices }
      });
      return true;
    } catch (e) {
      setError(e.message || '提交失败');
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Admin Live Actions
  async function runAdminLive(path, body = {}) {
    setBusy(true);
    setError('');
    try {
      const res = await quizAdminApi(path, { method: 'POST', adminToken, body });
      if (res.state) applyLiveSnapshot(res.state);
      if (path === 'live/finish') await fetchBanksAndHistory();
      return res;
    } catch (e) {
      if (e.status === 401) handleAdminTokenUpdate('');
      setError(e.message || '操作失败');
      return null;
    } finally {
      setBusy(false);
    }
  }

  const defaultName =
    currentUser?.name ||
    localStorage.getItem(PLAYER_NAME_KEY) ||
    '';

  const hasLiveRoom = liveState?.phase && liveState.phase !== 'idle';

  return (
    <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 shadow-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {onClose && (
              <button
                type="button"
                aria-label="返回主页"
                title="返回主页"
                onClick={onClose}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">返回主页</span>
              </button>
            )}
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-500 text-slate-950 flex items-center justify-center font-black shadow-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm sm:text-base font-black leading-tight">国培线上答题 & 统考竞技场</div>
                <div className="text-[10px] text-teal-300/90 flex items-center gap-1.5">
                  {connected ? (
                    <span className="inline-flex items-center gap-0.5 text-emerald-300">
                      <Wifi className="w-3 h-3" />实时同步已连接
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-amber-300">
                      <WifiOff className="w-3 h-3" />重连中…
                    </span>
                  )}
                  {hasLiveRoom && (
                    <span className="text-amber-300 font-bold">· 当前统考 {liveState.playerCount} 人在线</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Main Tabs */}
          <nav className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('live')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                tab === 'live'
                  ? 'bg-teal-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>联机统考</span>
              {hasLiveRoom && <span className="w-2 h-2 rounded-full bg-amber-300 animate-pulse" />}
            </button>

            <button
              type="button"
              onClick={() => setTab('practice')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                tab === 'practice'
                  ? 'bg-teal-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>自主刷题</span>
            </button>

            {adminToken && (
              <button
                type="button"
                aria-label="大屏投屏"
                title="大屏投屏"
                onClick={() => setTab('host')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                  tab === 'host'
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">大屏投屏</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTab('admin')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                tab === 'admin'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{adminToken ? '题库管理' : '社长控场'}</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-6">
        {error && tab !== 'live' && (
          <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700">
            {error}
          </div>
        )}

        {tab === 'live' && (
          <StudentArena
            liveState={liveState}
            player={player}
            defaultName={defaultName}
            clockOffsetMs={clockOffsetMs}
            busy={busy}
            error={error}
            onJoin={handleJoin}
            onSubmitAnswer={handleSubmitAnswer}
            onGoPractice={() => setTab('practice')}
          />
        )}

        {tab === 'practice' && (
          <PracticeMode
            banks={banks}
            isAdmin={Boolean(adminToken)}
            adminToken={adminToken}
          />
        )}

        {tab === 'host' && (
          <HostStage
            liveState={liveState}
            banks={banks}
            adminToken={adminToken}
            clockOffsetMs={clockOffsetMs}
            busy={busy}
            onOpenLobby={opts => runAdminLive('live/open', opts)}
            onStartMatch={() => runAdminLive('live/start')}
            onRevealNow={() => runAdminLive('live/reveal')}
            onNextQuestion={() => runAdminLive('live/next')}
            onFinishMatch={opts => runAdminLive('live/finish', opts)}
            onResetSession={() => runAdminLive('live/reset')}
            onKickPlayer={playerId => runAdminLive('live/kick', { playerId })}
            onExitProjection={() => setTab('admin')}
          />
        )}

        {tab === 'admin' && (
          <QuizAdminPanel
            adminToken={adminToken}
            onAdminLoginSuccess={handleAdminTokenUpdate}
            banks={banks}
            history={history}
            onBanksChanged={fetchBanksAndHistory}
            onLaunchProjection={() => setTab('host')}
          />
        )}
      </main>
    </div>
  );
}
