import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Send,
  Sparkles,
  Trophy,
  Users,
  XCircle
} from 'lucide-react';
import { LETTERS, OPTION_THEMES, TYPE_LABEL } from './quizApi';
import ChampionCelebration from './ChampionCelebration';

export default function StudentArena({
  liveState,
  player,
  defaultName,
  clockOffsetMs,
  busy,
  error,
  onJoin,
  onSubmitAnswer,
  onGoPractice
}) {
  const [nameInput, setNameInput] = useState(defaultName || '');
  const [selectedChoices, setSelectedChoices] = useState([]);
  const [localSubmitted, setLocalSubmitted] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const phase = liveState?.phase || 'idle';
  const q = liveState?.question;
  const myScore = player?.id && liveState?.scoreMap ? liveState.scoreMap[player.id] : null;
  const hasJoinedCurrentMatch = Boolean(player?.id && liveState?.matchId && player.matchId === liveState.matchId);
  const scoreUnit = liveState?.scoringMode === 'exam' ? '分' : '积分';

  // Reset local option picks whenever question changes
  useEffect(() => {
    setSelectedChoices([]);
    setLocalSubmitted(false);
  }, [liveState?.matchId, q?.index]);

  useEffect(() => {
    if (!['countdown', 'question', 'reveal'].includes(phase) || !liveState?.deadlineMs) return;
    const t = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(t);
  }, [phase, liveState?.deadlineMs]);

  const remainingMs = liveState?.deadlineMs
    ? Math.max(0, liveState.deadlineMs - (nowMs + clockOffsetMs))
    : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const totalSec = phase === 'countdown' ? 3 : (liveState?.questionTimeSec || 20);
  const pct = liveState?.deadlineMs ? Math.max(0, Math.min(100, (remainingMs / (totalSec * 1000)) * 100)) : 0;

  const isLocked = localSubmitted || Boolean(myScore?.submitted);
  const displayMyChoices = myScore?.myChoices || selectedChoices;

  async function handleOptionTap(letter) {
    if (phase !== 'question' || isLocked || busy || remainingMs <= 0) return;
    if (q.type === 'multi') {
      setSelectedChoices(prev =>
        prev.includes(letter) ? prev.filter(x => x !== letter) : [...prev, letter].sort()
      );
      return;
    }
    // Single / Judge: 1-tap instant submit for crisp mobile Kahoot feel!
    setSelectedChoices([letter]);
    const ok = await onSubmitAnswer(q.index, [letter]);
    if (ok) setLocalSubmitted(true);
  }

  async function handleConfirmMulti() {
    if (phase !== 'question' || isLocked || busy || selectedChoices.length === 0) return;
    const ok = await onSubmitAnswer(q.index, selectedChoices);
    if (ok) setLocalSubmitted(true);
  }

  // IDLE: No live match open right now
  if (phase === 'idle') {
    return (
      <div className="max-w-lg mx-auto rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg">
          <Trophy className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h3 className="text-xl font-black text-slate-900">全班联机统考大厅暂未开启</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            等待社长开启本场统考后，页面会自动刷新，届时<strong>无需登录</strong>，直接输入姓名即可加入 50 人同步抢答！
          </p>
        </div>
        <button
          type="button"
          onClick={onGoPractice}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-sm shadow-md cursor-pointer transition-all"
        >
          <BookOpen className="w-4 h-4" />
          <span>先去「自主刷题 / 背题模式」练手</span>
        </button>
      </div>
    );
  }

  // FINISHED: Champion Celebration on student phone too!
  if (phase === 'finished') {
    return (
      <ChampionCelebration
        bankTitle={liveState.bankTitle}
        podium={liveState.podium}
        top10={liveState.top10 || []}
        scoringMode={liveState.scoringMode}
        maxExamScore={liveState.maxExamScore}
        me={hasJoinedCurrentMatch ? player : null}
        myScore={myScore}
        isAdmin={false}
        onGoPractice={onGoPractice}
      />
    );
  }

  // JOIN GATE: Zero-login instant name entry
  if (!hasJoinedCurrentMatch) {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-gradient-to-b from-slate-900 to-teal-950 text-white p-6 sm:p-8 shadow-2xl border border-teal-400/30 space-y-5">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-xs font-extrabold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>统考大厅已开启 · 已有 {liveState.playerCount} 人入场</span>
          </span>
          <h3 className="text-xl sm:text-2xl font-black">{liveState.bankTitle}</h3>
          <p className="text-xs text-teal-200/90">
            共 {liveState.totalQuestions} 题 · 每题 {liveState.questionTimeSec} 秒 · 无需注册登录
          </p>
        </div>

        <form
          className="space-y-3.5"
          onSubmit={e => {
            e.preventDefault();
            if (nameInput.trim()) onJoin(nameInput.trim());
          }}
        >
          <div>
            <label className="text-xs font-bold text-teal-200 block mb-1.5">输入你的姓名（将显示在大屏排行榜）</label>
            <input
              type="text"
              required
              autoFocus
              maxLength={20}
              value={nameInput}
              onChange={e => setNameInput(e.target.value)}
              placeholder="例如：张三"
              className="w-full px-4 py-3.5 rounded-2xl bg-white text-slate-900 font-extrabold text-base outline-none ring-2 ring-transparent focus:ring-amber-400"
            />
          </div>
          {error && <div className="text-xs text-rose-300 font-bold bg-rose-950/60 border border-rose-500/40 rounded-xl px-3 py-2">{error}</div>}
          <button
            type="submit"
            disabled={busy || !nameInput.trim()}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-105 text-slate-950 font-black text-base shadow-xl cursor-pointer transition-all disabled:opacity-50"
          >
            {busy ? '正在入场…' : '⚡ 立即加入全班统考'}
          </button>
        </form>
      </div>
    );
  }

  // WAITING IN LOBBY
  if (phase === 'lobby') {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-gradient-to-b from-slate-900 to-teal-950 text-white p-6 sm:p-8 shadow-xl border border-teal-400/30 text-center space-y-5">
        <div
          className="w-20 h-20 mx-auto rounded-3xl flex items-center justify-center text-3xl font-black text-white shadow-xl border-2 border-white/30 quiz-pop-in"
          style={{ backgroundColor: player.color }}
        >
          {player.name.slice(0, 1)}
        </div>
        <div className="space-y-1">
          <div className="text-xs font-bold text-emerald-300">✅ 入场成功！请抬头看大屏幕</div>
          <h3 className="text-2xl font-black">{player.name}</h3>
          <p className="text-xs text-slate-300">{liveState.bankTitle}</p>
        </div>
        <div className="rounded-2xl bg-white/10 border border-white/15 p-4 flex items-center justify-center gap-2 text-sm font-bold text-amber-200">
          <Users className="w-4 h-4" />
          <span>全班已就位 {liveState.playerCount} 人 · 等待社长点击开始…</span>
        </div>
        <div className="flex items-center justify-center gap-1.5 text-xs text-teal-200/80">
          <Clock className="w-3.5 h-3.5 animate-spin" />
          <span>请保持屏幕常亮，开始后自动同步出题</span>
        </div>
      </div>
    );
  }

  // COUNTDOWN 3-2-1
  if (phase === 'countdown') {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-gradient-to-b from-slate-950 to-teal-950 text-white p-10 text-center border border-amber-400/40 shadow-2xl">
        <div className="text-sm font-bold text-teal-200 mb-3">统考即将开始！</div>
        <div
          key={remainingSec}
          className="text-8xl font-black text-amber-300 quiz-countdown-num"
        >
          {remainingSec > 0 ? remainingSec : 'GO!'}
        </div>
      </div>
    );
  }

  // QUESTION & REVEAL (Mobile-first crisp UI + floating score gain animation!)
  return (
    <div className="max-w-xl mx-auto space-y-3.5 pb-6">
      {/* Compact Player Status Header */}
      <div className="rounded-2xl bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-2 shadow-md">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0"
            style={{ backgroundColor: player.color }}
          >
            {player.name.slice(0, 1)}
          </span>
          <span className="font-extrabold text-sm truncate">{player.name}</span>
          {myScore?.streak >= 2 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-orange-500/30 text-orange-300 text-[11px] font-black shrink-0">
              <Flame className="w-3 h-3" />{myScore.streak}连击
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0 text-xs font-bold">
          {myScore?.rank && <span className="text-teal-300">第 {myScore.rank} 名</span>}
          <span className="px-2.5 py-1 rounded-xl bg-amber-400/20 text-amber-300 font-black tabular-nums">
            {myScore?.score ?? 0} {scoreUnit}
          </span>
        </div>
      </div>

      {/* Question Card */}
      {q && (
        <div className="relative rounded-3xl bg-white border border-slate-200 shadow-md p-4 sm:p-5 space-y-4">
          {/* Floating Score-Gain Animation on Reveal! */}
          {phase === 'reveal' && myScore?.delta > 0 && (
            <div className="pointer-events-none absolute -top-3 right-4 z-20 quiz-float-score">
              <div className="px-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black text-lg shadow-xl border-2 border-white">
                +{myScore.delta} {scoreUnit}! {myScore.streak >= 2 ? `🔥${myScore.streak}连击` : '✨'}
              </div>
            </div>
          )}

          {/* Progress & Timer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-lg bg-teal-600 text-white text-xs font-black">
                  第 {q.index + 1}/{q.total} 题
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                  {TYPE_LABEL[q.type]}
                </span>
              </div>
              {phase === 'question' ? (
                <span className={`text-lg font-black tabular-nums ${remainingSec <= 5 ? 'text-rose-600 animate-pulse' : 'text-teal-700'}`}>
                  {remainingSec}s
                </span>
              ) : (
                <span className="text-xs font-bold text-slate-500">已揭晓</span>
              )}
            </div>

            {phase === 'question' && (
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    remainingSec <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-teal-500 to-emerald-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>

          {/* Prompt */}
          <div className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed">
            {q.prompt}
          </div>

          {q.type === 'multi' && phase === 'question' && !isLocked && (
            <div className="text-xs font-bold text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-1.5">
              多选题：勾选所有正确选项后，点击下方「确认提交」
            </div>
          )}

          {/* Thumb-Friendly Options */}
          <div className="space-y-2.5">
            {q.options.map((opt, idx) => {
              const letter = LETTERS[idx];
              const isSelected = displayMyChoices.includes(letter);
              const isCorrect = phase === 'reveal' && q.answer?.includes(letter);
              const isWrongPicked = phase === 'reveal' && isSelected && !isCorrect;
              const theme = OPTION_THEMES[idx % OPTION_THEMES.length];

              let styleCls = 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900';
              if (phase === 'reveal') {
                if (isCorrect) styleCls = 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-2 ring-emerald-200';
                else if (isWrongPicked) styleCls = 'bg-rose-50 border-rose-400 text-rose-950 quiz-shake';
                else styleCls = 'bg-slate-50 border-slate-200 text-slate-400 opacity-65';
              } else if (isSelected) {
                styleCls = `${theme.bg} text-white border-transparent shadow-md`;
              }

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={phase !== 'question' || isLocked}
                  onClick={() => handleOptionTap(letter)}
                  className={`w-full text-left min-h-[54px] px-3.5 py-3 rounded-2xl border-2 font-bold text-sm sm:text-base flex items-center gap-3 transition-all cursor-pointer disabled:cursor-default active:scale-[0.99] ${styleCls}`}
                >
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${
                    isCorrect ? 'bg-emerald-600 text-white' :
                    isWrongPicked ? 'bg-rose-600 text-white' :
                    isSelected && phase === 'question' ? 'bg-black/25 text-white' :
                    'bg-slate-200 text-slate-800'
                  }`}>
                    {letter}
                  </span>
                  <span className="flex-1 leading-snug">{opt}</span>
                  {isSelected && phase === 'question' && <Check className="w-5 h-5 shrink-0" />}
                  {isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                  {isWrongPicked && <XCircle className="w-5 h-5 text-rose-600 shrink-0" />}
                </button>
              );
            })}
          </div>

          {/* Multi-select Confirm Button */}
          {q.type === 'multi' && phase === 'question' && !isLocked && (
            <button
              type="button"
              disabled={busy || selectedChoices.length === 0}
              onClick={handleConfirmMulti}
              className="w-full py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-black text-base shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
              <span>确认提交（已选 {selectedChoices.join('') || '无'}）</span>
            </button>
          )}

          {/* Locked Waiting Feedback */}
          {phase === 'question' && isLocked && (
            <div className="rounded-2xl bg-teal-50 border border-teal-200 px-4 py-3 text-center text-sm font-bold text-teal-800">
              ✅ 已锁定答案 <span className="font-black text-teal-950">{displayMyChoices.join('')}</span> · 等待倒计时结束揭晓（已答 {liveState.answeredCount}/{liveState.playerCount} 人）
            </div>
          )}

          {/* Reveal Feedback Card */}
          {phase === 'reveal' && (
            <div className="space-y-3 quiz-pop-in">
              <div className={`rounded-2xl p-4 border-2 flex items-center justify-between gap-3 ${
                myScore?.lastCorrect
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}>
                <div className="flex items-center gap-2.5">
                  {myScore?.lastCorrect ? (
                    <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-7 h-7 text-rose-600 shrink-0" />
                  )}
                  <div>
                    <div className="font-black text-base">
                      {myScore?.lastCorrect
                        ? `回答正确！+${myScore.delta} ${scoreUnit}`
                        : displayMyChoices.length === 0
                        ? '超时未作答'
                        : `回答有误（你选了 ${displayMyChoices.join('')}）`}
                    </div>
                    <div className="text-xs font-semibold opacity-80">
                      标准答案：{q.answer?.join('')} · 当前排名第 {myScore?.rank || '-'} 名
                    </div>
                  </div>
                </div>
                {myScore?.streak >= 2 && (
                  <span className="px-2.5 py-1 rounded-xl bg-orange-500 text-white text-xs font-black shrink-0">
                    🔥 {myScore.streak} 连击
                  </span>
                )}
              </div>

              {q.explanation && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <strong className="text-slate-900">💡 解析：</strong>{q.explanation}
                </div>
              )}

              <div className="text-center text-xs text-slate-500 font-semibold">
                等待社长在大屏切换下一题……
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
