import { lazy, Suspense, useEffect, useState } from 'react';
import { BookOpen, Lock, Spade, Sparkles, Trophy, Wand2, X } from 'lucide-react';

const PokerRoom = lazy(() => import('./poker/PokerRoom'));

function parsePokerHash() {
  const h = location.hash || '';
  if (h === '#poker') return { open: true, roomId: '' };
  const m = h.match(/^#poker\/([a-zA-Z0-9_-]+)$/);
  if (m) return { open: true, roomId: m[1] };
  return { open: false, roomId: '' };
}

export default function MiaomiaoEntry({ members, currentUser, ensureLoggedIn }) {
  const [hubOpen, setHubOpen] = useState(false);
  const [pokerOpen, setPokerOpen] = useState(() => parsePokerHash().open);
  const [initialRoomId, setInitialRoomId] = useState(() => parsePokerHash().roomId);
  const [pendingPoker, setPendingPoker] = useState(false);

  useEffect(() => {
    const onHash = () => {
      const parsed = parsePokerHash();
      if (parsed.open) {
        setInitialRoomId(parsed.roomId);
        if (currentUser) setPokerOpen(true);
        else {
          setPendingPoker(true);
          ensureLoggedIn?.();
        }
      } else {
        setPokerOpen(false);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [currentUser, ensureLoggedIn]);

  useEffect(() => {
    if (pendingPoker && currentUser) {
      setPendingPoker(false);
      setPokerOpen(true);
    }
  }, [pendingPoker, currentUser]);

  function openQuizArena() {
    setHubOpen(false);
    window.location.hash = '#quiz';
  }

  function openPokerTool() {
    setHubOpen(false);
    if (!currentUser) {
      setPendingPoker(true);
      ensureLoggedIn?.();
      return;
    }
    setPokerOpen(true);
  }

  function closePoker() {
    if (location.hash.startsWith('#poker')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    setPokerOpen(false);
    setInitialRoomId('');
  }

  return (
    <>
      <button
        type="button"
        title="妙妙工具（线上刷题统考 & 社团工具）"
        aria-label="妙妙工具"
        className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-600 hover:to-emerald-600 border border-teal-400/40 text-xs font-bold text-white cursor-pointer transition-all shadow-xs shrink-0"
        onClick={() => setHubOpen(true)}
      >
        <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        <span>妙妙工具</span>
      </button>

      {/* Miaomiao Toolbox Launcher (Zero Password, Zero Login Required!) */}
      {hubOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setHubOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
                  <Wand2 className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base font-black leading-tight">妙妙工具箱</h3>
                  <p className="text-[11px] text-teal-200/90">国培学习与社团实用小工具集合 · 无需密码直接进入</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHubOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              {/* Primary Legitimate Tool: Online Quiz Arena */}
              <button
                type="button"
                onClick={openQuizArena}
                className="w-full text-left rounded-2xl p-4 bg-gradient-to-br from-teal-50 via-emerald-50 to-white border-2 border-teal-400 hover:border-teal-500 hover:shadow-md transition-all cursor-pointer group"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shrink-0 group-hover:scale-105 transition-transform">
                    <Trophy className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-black text-slate-900">国培线上答题 & 全班统考</span>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black">
                        <Sparkles className="w-3 h-3" />免登录直进
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      支持 <strong>50 人同屏联机统考</strong>（大屏前 10 排行榜 + 冠军颁奖动画）与 <strong>平时自主刷题</strong>（考试/背题 · 全量/拟真 20单+5多+10判）。
                    </p>
                    <div className="flex items-center gap-2 mt-2 text-[11px] font-bold text-teal-700">
                      <span className="inline-flex items-center gap-1"><Trophy className="w-3 h-3" />全班抢答</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1"><BookOpen className="w-3 h-3" />背题拟真</span>
                      <span>·</span>
                      <span>直达地址 #quiz</span>
                    </div>
                  </div>
                </div>
              </button>

              {/* Secondary Tool: Existing Poker Chip Tracker (retains password protection) */}
              <button
                type="button"
                onClick={openPokerTool}
                className="w-full text-left rounded-2xl p-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 transition-all cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 text-amber-300 flex items-center justify-center shrink-0">
                    <Spade className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                      <span>桌游筹码台 & 线上发牌局</span>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[10px] font-bold">
                        <Lock className="w-2.5 h-2.5" />需口令
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">社团内部娱乐计分小工具（保留原口令验证）</div>
                  </div>
                </div>
                <span className="text-xs font-bold text-slate-400 shrink-0">进入 →</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pokerOpen && currentUser && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs text-white text-xs font-semibold">
              正在打开筹码台…
            </div>
          }
        >
          <PokerRoom
            members={members}
            currentUser={currentUser}
            initialRoomId={initialRoomId}
            onClose={closePoker}
          />
        </Suspense>
      )}
    </>
  );
}
