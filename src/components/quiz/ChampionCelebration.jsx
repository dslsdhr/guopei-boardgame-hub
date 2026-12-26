import { useEffect, useRef } from 'react';
import { Crown, Flame, Medal, Sparkles, Trophy, Unlock } from 'lucide-react';

export default function ChampionCelebration({
  bankTitle,
  podium = [],
  top10 = [],
  scoringMode = 'arena',
  maxExamScore = 100,
  me,
  myScore,
  isAdmin,
  bankWasClassified,
  busy,
  onUnlockAndFinish,
  onResetToLobby,
  onGoPractice
}) {
  const canvasRef = useRef(null);

  // Pure HTML5 Canvas celebratory fireworks + gold confetti (zero external deps)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = canvas.offsetWidth || window.innerWidth);
    let height = (canvas.height = canvas.offsetHeight || window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth || window.innerWidth;
      height = canvas.height = canvas.offsetHeight || window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const colors = ['#facc15', '#fb923c', '#34d399', '#38bdf8', '#f472b6', '#a78bfa', '#ffffff'];
    const confetti = Array.from({ length: 110 }, () => ({
      x: Math.random() * width,
      y: -Math.random() * height,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 1.6 + Math.random() * 2.6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.14,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    const sparks = [];
    function spawnFirework() {
      const cx = width * (0.18 + Math.random() * 0.64);
      const cy = height * (0.14 + Math.random() * 0.34);
      const col = colors[Math.floor(Math.random() * (colors.length - 1))];
      for (let i = 0; i < 36; i++) {
        const ang = (Math.PI * 2 * i) / 36 + (Math.random() - 0.5) * 0.15;
        const spd = 2.2 + Math.random() * 4.4;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          alpha: 1,
          decay: 0.014 + Math.random() * 0.012,
          r: 2 + Math.random() * 2.2,
          color: col
        });
      }
    }

    spawnFirework();
    setTimeout(spawnFirework, 450);
    const fwInterval = setInterval(spawnFirework, 1450);

    function tick() {
      ctx.clearRect(0, 0, width, height);

      for (const c of confetti) {
        c.x += c.vx;
        c.y += c.vy;
        c.rot += c.vrot;
        if (c.y > height + 20) {
          c.y = -20;
          c.x = Math.random() * width;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.06;
        sp.vx *= 0.985;
        sp.alpha -= sp.decay;
        if (sp.alpha <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = sp.alpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(fwInterval);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const first = podium[0] || top10[0];
  const second = podium[1] || top10[1];
  const third = podium[2] || top10[2];
  const scoreUnit = scoringMode === 'exam' ? '分' : '积分';

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-slate-950 via-teal-950 to-slate-950 text-white p-5 sm:p-8 border border-amber-400/30 shadow-2xl">
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-0"
      />

      <div className="relative z-10 max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs sm:text-sm font-bold tracking-wide">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{bankTitle || '国培全班统考'} · 荣耀颁奖台</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-100 bg-clip-text text-transparent">
            {first ? `🎉 恭喜冠军：${first.name}！` : '本场统考圆满结束！'}
          </h2>
          {first && (
            <p className="text-sm sm:text-base text-teal-100/90 font-semibold">
              总成绩 <span className="text-amber-300 font-black">{first.score} {scoreUnit}</span>
              {' · '}答对 <span className="text-emerald-300 font-bold">{first.correctCount}</span> 题
              {scoringMode === 'arena' && (
                <> · 折合统考分 <span className="text-sky-300 font-bold">{first.examScore}/{maxExamScore}</span></>
              )}
            </p>
          )}
        </div>

        {/* 3-Step Olympic Podium */}
        <div className="grid grid-cols-3 items-end gap-2 sm:gap-5 max-w-2xl mx-auto pt-4">
          {/* 2nd Place */}
          <div className="flex flex-col items-center">
            {second ? (
              <>
                <div
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-lg sm:text-2xl font-black text-white shadow-lg border-2 border-slate-200/70 mb-2 quiz-pop-in"
                  style={{ backgroundColor: second.color || '#475569' }}
                >
                  {second.name.slice(0, 1)}
                </div>
                <div className="text-xs sm:text-base font-extrabold truncate max-w-full px-1">{second.name}</div>
                <div className="text-[11px] sm:text-xs text-slate-300 font-bold mb-2">{second.score} {scoreUnit}</div>
              </>
            ) : <div className="h-20" />}
            <div
              className="w-full h-24 sm:h-32 rounded-t-2xl bg-gradient-to-b from-slate-300 via-slate-400 to-slate-600 text-slate-950 flex flex-col items-center justify-center shadow-xl quiz-podium-rise"
              style={{ animationDelay: '0.18s' }}
            >
              <Medal className="w-6 h-6 sm:w-8 sm:h-8 text-slate-800" />
              <span className="text-xl sm:text-2xl font-black">亚军</span>
            </div>
          </div>

          {/* 1st Place Champion */}
          <div className="flex flex-col items-center">
            {first ? (
              <>
                <Crown className="w-8 h-8 sm:w-11 sm:h-11 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)] mb-1 quiz-crown-float" />
                <div
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-black text-white shadow-[0_0_28px_rgba(251,191,36,0.45)] border-2 border-amber-300 mb-2 quiz-pop-in"
                  style={{ backgroundColor: first.color || '#0d9488' }}
                >
                  {first.name.slice(0, 1)}
                </div>
                <div className="text-sm sm:text-xl font-black text-amber-200 truncate max-w-full px-1">{first.name}</div>
                <div className="text-xs sm:text-sm text-amber-300 font-extrabold mb-2">{first.score} {scoreUnit}</div>
              </>
            ) : <div className="h-24" />}
            <div
              className="w-full h-32 sm:h-44 rounded-t-2xl bg-gradient-to-b from-amber-300 via-yellow-400 to-amber-600 text-slate-950 flex flex-col items-center justify-center shadow-[0_0_32px_rgba(251,191,36,0.35)] quiz-podium-rise"
              style={{ animationDelay: '0.05s' }}
            >
              <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-amber-950" />
              <span className="text-2xl sm:text-3xl font-black">冠军</span>
            </div>
          </div>

          {/* 3rd Place */}
          <div className="flex flex-col items-center">
            {third ? (
              <>
                <div
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-lg sm:text-2xl font-black text-white shadow-lg border-2 border-amber-600/70 mb-2 quiz-pop-in"
                  style={{ backgroundColor: third.color || '#b45309' }}
                >
                  {third.name.slice(0, 1)}
                </div>
                <div className="text-xs sm:text-base font-extrabold truncate max-w-full px-1">{third.name}</div>
                <div className="text-[11px] sm:text-xs text-amber-200/80 font-bold mb-2">{third.score} {scoreUnit}</div>
              </>
            ) : <div className="h-20" />}
            <div
              className="w-full h-20 sm:h-24 rounded-t-2xl bg-gradient-to-b from-amber-500 via-orange-600 to-amber-800 text-white flex flex-col items-center justify-center shadow-xl quiz-podium-rise"
              style={{ animationDelay: '0.3s' }}
            >
              <Medal className="w-5 h-5 sm:w-7 sm:h-7 text-amber-200" />
              <span className="text-lg sm:text-xl font-black">季军</span>
            </div>
          </div>
        </div>

        {/* Personal Summary Card for Student */}
        {me && myScore && (
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white" style={{ backgroundColor: me.color }}>
                {me.name.slice(0, 1)}
              </span>
              <div>
                <div className="text-xs text-teal-200 font-semibold">我的最终战绩</div>
                <div className="text-base font-black">
                  第 <span className="text-amber-300">{myScore.rank}</span> 名 · {myScore.score} {scoreUnit}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-slate-200">
              <span>答对 {myScore.correctCount} 题</span>
              <span>统考折算 {myScore.examScore}/{maxExamScore} 分</span>
            </div>
          </div>
        )}

        {/* Top 10 Honor Roll */}
        {top10.length > 0 && (
          <div className="rounded-2xl bg-slate-900/80 border border-slate-700/70 p-4">
            <div className="text-sm font-extrabold text-amber-300 mb-3 flex items-center gap-1.5">
              <Trophy className="w-4 h-4" />
              <span>全班前 10 荣誉榜</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {top10.map(p => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                    me?.id === p.id
                      ? 'bg-emerald-500/20 border-emerald-400/60'
                      : 'bg-slate-800/70 border-slate-700/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                        p.rank === 1 ? 'bg-amber-400 text-slate-950' :
                        p.rank === 2 ? 'bg-slate-300 text-slate-950' :
                        p.rank === 3 ? 'bg-amber-700 text-white' :
                        'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {p.rank}
                    </span>
                    <span className="font-bold text-sm truncate">{p.name}</span>
                    {p.maxStreak >= 3 && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/25 text-orange-300 font-bold shrink-0">
                        <Flame className="w-3 h-3" />{p.maxStreak}连击
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <div className="text-sm font-black text-amber-300">{p.score}</div>
                    <div className="text-[10px] text-slate-400">对 {p.correctCount} 题 · {p.examScore}分</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {isAdmin ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onUnlockAndFinish}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg cursor-pointer transition-all disabled:opacity-50"
              >
                <Unlock className="w-4 h-4" />
                <span>{bankWasClassified ? '归档统考并解封题库（开放全员刷题）' : '归档本场成绩'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onResetToLobby}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold text-sm cursor-pointer transition-all"
              >
                关闭大厅 / 开启下一场
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onGoPractice}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-sm shadow-lg cursor-pointer transition-all"
            >
              前往自主刷题 / 背题巩固
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
