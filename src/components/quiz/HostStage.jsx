import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  Flame,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  SkipForward,
  StopCircle,
  Trophy,
  Unlock,
  Users,
  X
} from 'lucide-react';
import { LETTERS, OPTION_THEMES, TYPE_LABEL } from './quizApi';
import ChampionCelebration from './ChampionCelebration';

export default function HostStage({
  liveState,
  banks,
  adminToken,
  clockOffsetMs,
  busy,
  onOpenLobby,
  onStartMatch,
  onRevealNow,
  onNextQuestion,
  onFinishMatch,
  onResetSession,
  onKickPlayer,
  onExitProjection
}) {
  const [selectedBankId, setSelectedBankId] = useState(() => banks[0]?.id || '');
  const [scope, setScope] = useState('sim');
  const [questionTimeSec, setQuestionTimeSec] = useState(20);
  const [scoringMode, setScoringMode] = useState('arena');
  const [autoNextSec, setAutoNextSec] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const stageRef = useRef(null);

  useEffect(() => {
    if (!selectedBankId && banks.length > 0) setSelectedBankId(banks[0].id);
  }, [banks, selectedBankId]);

  useEffect(() => {
    if (!liveState || !['countdown', 'question', 'reveal'].includes(liveState.phase) || !liveState.deadlineMs) return;
    const t = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(t);
  }, [liveState?.phase, liveState?.deadlineMs]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const joinUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}#quiz`;
  }, []);

  const remainingMs = liveState?.deadlineMs
    ? Math.max(0, liveState.deadlineMs - (nowMs + clockOffsetMs))
    : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const totalSec = liveState?.phase === 'countdown' ? 3 : (liveState?.questionTimeSec || 20);
  const pct = liveState?.deadlineMs ? Math.max(0, Math.min(100, (remainingMs / (totalSec * 1000)) * 100)) : 0;

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement && stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {}
  }

  function handleCopyUrl() {
    navigator.clipboard?.writeText(joinUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  }

  const phase = liveState?.phase || 'idle';
  const q = liveState?.question;
  const top10 = liveState?.top10 || [];
  const scoreUnit = liveState?.scoringMode === 'exam' ? '分' : '积分';

  if (!adminToken) {
    return (
      <div className="rounded-3xl bg-slate-900 text-white p-8 text-center space-y-3 border border-slate-700">
        <p className="text-lg font-bold">请先在「社长控场与题库」标签页验证社长管理密码，即可开启大屏投屏统考。</p>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className="min-h-[78vh] rounded-3xl bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900 text-white p-4 sm:p-6 border border-teal-500/30 shadow-2xl flex flex-col gap-4"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg font-black">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-xl font-black tracking-tight">国培全班联机统考 · 大屏投屏控场</h2>
              {liveState?.bankWasClassified && phase !== 'idle' && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[11px] font-extrabold">
                  绝密统考中
                </span>
              )}
            </div>
            <div className="text-xs text-teal-200/80">
              {phase === 'idle'
                ? '选择题库并开启大厅，全班手机端输入姓名即可同步入场'
                : `${liveState.bankTitle} · 已入场 ${liveState.playerCount} 人`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? '退出全屏' : '投屏全屏'}</span>
          </button>
          {onExitProjection && (
            <button
              type="button"
              onClick={onExitProjection}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              返回常规视图
            </button>
          )}
        </div>
      </div>

      {/* PHASE: IDLE — Select bank & open lobby */}
      {phase === 'idle' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-start py-2">
          <div className="lg:col-span-7 space-y-4 bg-white/5 rounded-2xl p-5 border border-white/10">
            <h3 className="text-base font-extrabold text-amber-300">第一步：选择本场统考题库与规则</h3>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300 block">选择出题题库</label>
              <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-1">
                {banks.map(b => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBankId(b.id)}
                    className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      selectedBankId === b.id
                        ? 'bg-teal-500/25 border-teal-400 shadow-[0_0_20px_rgba(20,184,166,0.2)]'
                        : 'bg-slate-900/60 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm sm:text-base">{b.title}</span>
                        {b.isClassified ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[11px] font-bold">
                            <Lock className="w-3 h-3" />绝密启用前
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
                            <Unlock className="w-3 h-3" />已开放刷题
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-300 mt-1">
                        共 {b.totalCount} 题（单选 {b.singleCount} · 多选 {b.multiCount} · 判断 {b.judgeCount}）
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center ${
                      selectedBankId === b.id ? 'border-teal-300 bg-teal-400 text-slate-950' : 'border-slate-500'
                    }`}>
                      {selectedBankId === b.id && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">抽题模式</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(() => {
                    const sb = banks.find(b => b.id === selectedBankId) || banks[0];
                    const sc = sb?.simCounts;
                    const simLabel = sc ? `拟真 ${sc.total} 题` : '拟真 35 题';
                    const simSub = sc ? `${sc.single}单+${sc.multi}多+${sc.judge}判` : '20单+5多+10判';
                    return [
                      ['sim', simLabel, simSub],
                      ['full', '全量题库', '全部题目'],
                      ['quick10', '快闪 10 题', '热身赛']
                    ];
                  })().map(([id, label, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setScope(id)}
                      className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                        scope === id
                          ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                          : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{label}</div>
                      <div className="text-[10px] opacity-80">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">每题固定答题时长</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[15, 20, 25, 30].map(sec => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setQuestionTimeSec(sec)}
                      className={`py-2.5 rounded-xl border text-xs font-extrabold cursor-pointer ${
                        questionTimeSec === sec
                          ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                          : 'bg-slate-900/60 border-white/10 text-slate-300'
                      }`}
                    >
                      {sec} 秒
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">计分与动效模式</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(() => {
                    const sb = banks.find(b => b.id === selectedBankId) || banks[0];
                    const sc = sb?.simCounts;
                    const examSub = sc
                      ? `${sc.singlePoints ?? 3} / ${sc.multiPoints ?? 4} / ${sc.judgePoints ?? 2} 分（满分${sc.maxScore}）`
                      : '3 / 4 / 2 分（满分100）';
                    return [
                      ['arena', '⚡ 竞技加分', '速度+连击加成'],
                      ['exam', '📝 拟真分制', examSub]
                    ];
                  })().map(([id, label, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setScoringMode(id)}
                      className={`p-2 rounded-xl border text-left cursor-pointer ${
                        scoringMode === id
                          ? 'bg-teal-500/25 border-teal-300 text-teal-100'
                          : 'bg-slate-900/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{label}</div>
                      <div className="text-[10px] opacity-80">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">切题节奏</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    [0, '社长手动切题', '方便大屏讲解'],
                    [6, '揭晓后 6 秒自动', '全自动快节奏']
                  ].map(([val, label, sub]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAutoNextSec(val)}
                      className={`p-2 rounded-xl border text-left cursor-pointer ${
                        autoNextSec === val
                          ? 'bg-teal-500/25 border-teal-300 text-teal-100'
                          : 'bg-slate-900/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{label}</div>
                      <div className="text-[10px] opacity-80">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || !selectedBankId}
              onClick={() => onOpenLobby({ bankId: selectedBankId, scope, questionTimeSec, scoringMode, autoNextSec })}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-400 hover:brightness-105 text-slate-950 font-black text-base shadow-xl cursor-pointer transition-all disabled:opacity-50"
            >
              🚀 开启全班联机大厅（允许同学入场）
            </button>
          </div>

          <div className="lg:col-span-5 bg-white/5 rounded-2xl p-5 border border-white/10 space-y-3">
            <h3 className="text-base font-extrabold text-teal-300">大屏统考流程说明</h3>
            <ol className="space-y-2.5 text-sm text-slate-200 list-decimal pl-5 leading-relaxed">
              <li>点击<strong>「开启全班联机大厅」</strong>，把本页投屏到大屏幕（支持点击右上角全屏）。</li>
              <li>全班 50 位同学用手机访问直达链接 <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-xs">{joinUrl}</code>，无需登录，直接输入姓名即可加入。</li>
              <li>大屏实时看到所有同学入场后，社长点击<strong>「全员同步开始答题」</strong>，所有手机同时倒计时。</li>
              <li>每题揭晓实时展示选项柱状图、标准解析与<strong>前 10 排行榜</strong>；全卷结束自动播放<strong>恭喜冠军领奖台动画</strong>。</li>
              <li>社长点击<strong>「结束统考并解封题库」</strong>后，绝密题库自动解封，全班平时可随时自主刷题背题。</li>
            </ol>
          </div>
        </div>
      )}

      {/* PHASE: LOBBY — Waiting for 50 students to join */}
      {phase === 'lobby' && (
        <div className="flex-1 flex flex-col gap-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-white/5 rounded-2xl p-5 border border-amber-400/25">
            <div className="lg:col-span-7 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">手机端免登录直达入口</div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg sm:text-2xl font-black text-white font-mono break-all bg-slate-950/70 px-3.5 py-2 rounded-xl border border-teal-400/40">
                  {joinUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? '已复制链接!' : '复制发微信群'}</span>
                </button>
              </div>
              <div className="text-xs text-slate-300">
                本场配置：<strong>{liveState.bankTitle}</strong> · 共 <strong>{liveState.totalQuestions}</strong> 题 · 每题 <strong>{liveState.questionTimeSec} 秒</strong> · {liveState.scoringMode === 'arena' ? '竞技速度连击积分' : '拟真考试分制'}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-3">
              <div className="px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-teal-400/40 text-center">
                <div className="text-[11px] text-teal-300 font-bold">当前已就位</div>
                <div className="text-3xl font-black text-amber-300 leading-tight">{liveState.playerCount} <span className="text-sm text-slate-300">人</span></div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onStartMatch}
                className="inline-flex items-center gap-2 px-6 py-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-105 text-slate-950 font-black text-lg shadow-[0_0_28px_rgba(52,211,153,0.4)] cursor-pointer transition-all disabled:opacity-50"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>全员开始答题！</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onResetSession}
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />重选
              </button>
            </div>
          </div>

          {/* 50-Person Live Name Wall */}
          <div className="flex-1 bg-slate-950/50 rounded-2xl p-5 border border-white/10">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-extrabold text-teal-200 flex items-center gap-2">
                <Users className="w-4 h-4" />
                <span>已入场同学实时墙（点击头像可移出误入昵称）</span>
              </div>
            </div>
            {(liveState.players || []).length === 0 ? (
              <div className="h-44 flex items-center justify-center text-slate-400 text-base font-semibold">
                等待同学们在手机端输入姓名加入……
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {(liveState.players || []).map(p => (
                  <div
                    key={p.id}
                    className="group inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-2xl bg-slate-800/90 border border-white/15 quiz-pop-in"
                  >
                    <span
                      className="w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black text-white shadow-xs"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.name.slice(0, 1)}
                    </span>
                    <span className="font-bold text-sm sm:text-base">{p.name}</span>
                    <button
                      type="button"
                      title="移出大厅"
                      onClick={() => onKickPlayer(p.id)}
                      className="opacity-40 group-hover:opacity-100 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHASE: COUNTDOWN 3-2-1 */}
      {phase === 'countdown' && (
        <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
          <div className="text-xl sm:text-2xl font-bold text-teal-200 mb-4">{liveState.bankTitle} · 全员准备！</div>
          <div
            key={remainingSec}
            className="text-8xl sm:text-9xl font-black text-amber-300 drop-shadow-[0_0_32px_rgba(251,191,36,0.55)] quiz-countdown-num"
          >
            {remainingSec > 0 ? remainingSec : 'GO!'}
          </div>
          <div className="mt-6 text-sm text-slate-300">共 {liveState.playerCount} 位同学正在同步起跑…</div>
        </div>
      )}

      {/* PHASE: QUESTION or REVEAL — Projector 2-Column Stage */}
      {(phase === 'question' || phase === 'reveal') && q && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
          {/* Left 8 cols: Question + Options + Distribution */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* Progress & Timer */}
            <div className="bg-white/5 rounded-2xl p-4 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-xl bg-teal-500 text-slate-950 font-black text-sm">
                    第 {q.index + 1} / {q.total} 题
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-white/10 text-amber-200 font-bold text-xs">
                    {TYPE_LABEL[q.type]} · {q.module}
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-white/10 text-teal-200 font-bold text-xs">
                    已作答 {liveState.answeredCount} / {liveState.playerCount} 人
                  </span>
                </div>

                {phase === 'question' ? (
                  <div className={`text-2xl sm:text-3xl font-black tabular-nums px-3.5 py-1 rounded-2xl border ${
                    remainingSec <= 5
                      ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                      : 'bg-amber-400/15 border-amber-300/50 text-amber-300'
                  }`}>
                    {remainingSec}s
                  </div>
                ) : (
                  <div className="px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-sm font-black">
                    标准答案：{q.answer?.join('')} · 答对 {q.correctCount || 0} 人
                  </div>
                )}
              </div>

              {phase === 'question' && (
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 rounded-full ${
                      remainingSec <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-teal-400 to-amber-300'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>

            {/* Big Readable Prompt */}
            <div className="bg-white/10 rounded-2xl p-5 sm:p-6 border border-white/15">
              <div className="text-xl sm:text-2xl xl:text-3xl font-black leading-snug tracking-tight">
                {q.prompt}
              </div>
            </div>

            {/* Options Grid */}
            <div className={`grid gap-3 ${q.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
              {q.options.map((opt, idx) => {
                const letter = LETTERS[idx];
                const theme = OPTION_THEMES[idx % OPTION_THEMES.length];
                const isCorrect = phase === 'reveal' && q.answer?.includes(letter);
                const isDimmed = phase === 'reveal' && !isCorrect;
                const voteCount = phase === 'reveal' ? (q.optionCounts?.[letter] || 0) : 0;
                const votePct = liveState.playerCount > 0 ? Math.round((voteCount / liveState.playerCount) * 100) : 0;

                return (
                  <div
                    key={letter}
                    className={`relative overflow-hidden rounded-2xl p-4 sm:p-5 border-2 transition-all ${
                      isCorrect
                        ? 'bg-emerald-600 border-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.5)] scale-[1.01]'
                        : isDimmed
                        ? 'bg-slate-900/70 border-slate-700/60 opacity-55'
                        : `${theme.bg} ${theme.border}`
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg font-black shrink-0 ${
                        isCorrect ? 'bg-white text-emerald-700' : theme.badge
                      }`}>
                        {letter}
                      </span>
                      <div className="text-base sm:text-lg font-bold leading-snug flex-1">{opt}</div>
                      {phase === 'reveal' && (
                        <div className="text-right shrink-0">
                          <div className="text-sm font-black">{voteCount} 人</div>
                          <div className="text-[11px] opacity-80">{votePct}%</div>
                        </div>
                      )}
                    </div>
                    {phase === 'reveal' && (
                      <div className="mt-2.5 h-1.5 rounded-full bg-black/25 overflow-hidden">
                        <div className="h-full bg-white/85 rounded-full transition-all duration-500" style={{ width: `${votePct}%` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Explanation Banner on Reveal */}
            {phase === 'reveal' && q.explanation && (
              <div className="rounded-2xl bg-emerald-950/70 border border-emerald-400/40 p-4 text-sm sm:text-base text-emerald-100 leading-relaxed quiz-pop-in">
                <strong className="text-emerald-300">💡 官方解析：</strong>{q.explanation}
              </div>
            )}

            {/* Host Controls Bar */}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2">
                {phase === 'question' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onRevealNow}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm cursor-pointer transition-all"
                  >
                    <Eye className="w-4 h-4" />
                    <span>提前结束本题并揭晓</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onNextQuestion}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-105 text-slate-950 font-black text-base shadow-lg cursor-pointer transition-all"
                  >
                    <SkipForward className="w-5 h-5" />
                    <span>{q.index + 1 >= q.total ? '揭晓总冠军颁奖台 🏆' : `进入第 ${q.index + 2} 题`}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => onFinishMatch({ unlockBank: true })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 font-bold text-xs cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
                <span>手动结束统考并颁奖</span>
              </button>
            </div>
          </div>

          {/* Right 4 cols: Live Top 10 Leaderboard */}
          <div className="lg:col-span-4 bg-slate-950/60 rounded-2xl p-4 border border-white/10 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm sm:text-base font-black text-amber-300 flex items-center gap-2">
                <Trophy className="w-4 h-4" />
                <span>实时前 10 排行榜</span>
              </div>
              <span className="text-xs text-slate-400">{liveState.playerCount} 人参赛</span>
            </div>

            <div className="space-y-1.5 flex-1">
              {top10.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs">暂无参赛同学</div>
              ) : (
                top10.map(p => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${
                      p.rank === 1
                        ? 'bg-amber-400/15 border-amber-400/50'
                        : p.rank <= 3
                        ? 'bg-teal-500/10 border-teal-400/30'
                        : 'bg-slate-900/70 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                          p.rank === 1 ? 'bg-amber-400 text-slate-950' :
                          p.rank === 2 ? 'bg-slate-300 text-slate-950' :
                          p.rank === 3 ? 'bg-amber-700 text-white' :
                          'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {p.rank}
                      </span>
                      <span className="font-bold text-sm truncate">{p.name}</span>
                      {p.streak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/25 text-orange-300 font-extrabold shrink-0">
                          <Flame className="w-3 h-3" />{p.streak}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {phase === 'reveal' && p.lastDelta > 0 && (
                        <span className="text-xs font-black text-emerald-300 quiz-pop-in">
                          +{p.lastDelta}
                        </span>
                      )}
                      <span className="text-sm font-black text-amber-200 tabular-nums">
                        {p.score} <span className="text-[10px] font-normal text-slate-400">{scoreUnit}</span>
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PHASE: FINISHED — Champion Celebration */}
      {phase === 'finished' && (
        <ChampionCelebration
          bankTitle={liveState.bankTitle}
          podium={liveState.podium}
          top10={top10}
          scoringMode={liveState.scoringMode}
          maxExamScore={liveState.maxExamScore}
          isAdmin={true}
          bankWasClassified={liveState.bankWasClassified}
          busy={busy}
          onUnlockAndFinish={() => onFinishMatch({ unlockBank: true })}
          onResetToLobby={onResetSession}
        />
      )}
    </div>
  );
}
