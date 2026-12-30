import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Filter,
  Lock,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Unlock,
  XCircle
} from 'lucide-react';
import { LETTERS, TYPE_COLOR, TYPE_LABEL, quizApi } from './quizApi';

function sameSet(a = [], b = []) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

export default function PracticeMode({ banks, isAdmin, adminToken }) {
  const [activePaper, setActivePaper] = useState(null); // { bank, scope, maxScore, questions }
  const [studyMode, setStudyMode] = useState('exam'); // 'exam' | 'memorize'
  const [scopeChoice, setScopeChoice] = useState('sim'); // 'sim' | 'full'
  const [shuffleFull, setShuffleFull] = useState(false);
  const [loadingBankId, setLoadingBankId] = useState('');
  const [error, setError] = useState('');

  // Exam / Memorize session state
  const [answers, setAnswers] = useState({}); // { [qId]: ['A'] }
  const [checkedIds, setCheckedIds] = useState({}); // for memorize instant check
  const [showAllAnswers, setShowAllAnswers] = useState(true); // memorize toggle: direct answer vs click-to-reveal
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [moduleFilter, setModuleFilter] = useState('全部');
  const [currentIdx, setCurrentIdx] = useState(0);

  async function startPractice(bank, mode, scope) {
    setError('');
    if (!bank.canPractice) {
      setError('【绝密启用前】该题库尚未解封，须等待社长开放并手动结束统考后方可自主刷题！');
      return;
    }
    setLoadingBankId(bank.id);
    try {
      const qs = new URLSearchParams({
        scope,
        shuffle: scope === 'full' && shuffleFull ? '1' : '0'
      });
      const paper = await quizApi(`banks/${encodeURIComponent(bank.id)}/practice?${qs}`, {
        adminToken: isAdmin ? adminToken : ''
      });
      setActivePaper(paper);
      setStudyMode(mode);
      setAnswers({});
      setCheckedIds({});
      setShowAllAnswers(mode === 'memorize');
      setExamSubmitted(false);
      setOnlyWrong(false);
      setModuleFilter('全部');
      setCurrentIdx(0);
    } catch (err) {
      setError(err.message || '加载题库失败');
    } finally {
      setLoadingBankId('');
    }
  }

  function exitPaper() {
    setActivePaper(null);
    setExamSubmitted(false);
    setOnlyWrong(false);
  }

  const modules = useMemo(() => {
    if (!activePaper) return ['全部'];
    const set = new Set(activePaper.questions.map(q => q.module || '综合'));
    return ['全部', ...set];
  }, [activePaper]);

  const examReport = useMemo(() => {
    if (!activePaper) return null;
    let totalScore = 0;
    let correctCount = 0;
    const byType = {
      single: { total: 0, correct: 0, score: 0, max: 0 },
      multi: { total: 0, correct: 0, score: 0, max: 0 },
      judge: { total: 0, correct: 0, score: 0, max: 0 }
    };
    const wrongIds = new Set();

    for (const q of activePaper.questions) {
      const pts = Number(q.examPoints || 0);
      const t = byType[q.type];
      if (t) {
        t.total += 1;
        t.max = Number((t.max + pts).toFixed(1));
      }
      const picked = answers[q.id] || [];
      if (sameSet(picked, q.answer)) {
        correctCount += 1;
        totalScore = Number((totalScore + pts).toFixed(1));
        if (t) {
          t.correct += 1;
          t.score = Number((t.score + pts).toFixed(1));
        }
      } else {
        wrongIds.add(q.id);
      }
    }
    return {
      totalScore,
      maxScore: activePaper.maxScore,
      correctCount,
      totalCount: activePaper.questions.length,
      accuracy: activePaper.questions.length > 0
        ? Math.round((correctCount / activePaper.questions.length) * 100)
        : 0,
      byType,
      wrongIds
    };
  }, [activePaper, answers]);

  function toggleChoice(q, letter) {
    if (studyMode === 'exam' && examSubmitted) return;
    setAnswers(prev => {
      const cur = prev[q.id] || [];
      if (q.type === 'multi') {
        const next = cur.includes(letter) ? cur.filter(x => x !== letter) : [...cur, letter].sort();
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [letter] };
    });
    if (studyMode === 'memorize' && q.type !== 'multi') {
      setCheckedIds(prev => ({ ...prev, [q.id]: true }));
    }
  }

  // ===== BANK SELECTION SCREEN =====
  if (!activePaper) {
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Practice Config Card */}
        <div className="rounded-3xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-black text-slate-900">自主刷题 / 背题中心</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                自由选择抽题范围（拟真卷 / 全量库）与练习模式（考试模式 / 背题模式）
              </p>
            </div>
            {isAdmin && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>社长特权已激活 · 绝密题库可直接刷</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setScopeChoice('sim')}
              className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                scopeChoice === 'sim'
                  ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-100'
                  : 'bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-sm text-slate-900">🎯 拟真题库（随机组卷）</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-teal-600 text-white">满分 100 分</span>
              </div>
              <div className="text-xs text-slate-600 mt-1">
                按各课程官方考核配比随机抽题组卷（满分 100 分，具体题数与分值见下方题库卡片标注）
              </div>
            </button>

            <button
              type="button"
              onClick={() => setScopeChoice('full')}
              className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                scopeChoice === 'full'
                  ? 'bg-teal-50 border-teal-500 ring-2 ring-teal-100'
                  : 'bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-sm text-slate-900">📚 全量题库（无遗漏扫盲）</span>
                <label
                  onClick={e => e.stopPropagation()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={shuffleFull}
                    onChange={e => setShuffleFull(e.target.checked)}
                    className="rounded accent-teal-600"
                  />
                  <Shuffle className="w-3 h-3" />乱序
                </label>
              </div>
              <div className="text-xs text-slate-600 mt-1">
                包含该模块全部单选、多选、判断题，适合考前逐条过一遍或按模块专项背题
              </div>
            </button>
          </div>

          {error && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700">
              {error}
            </div>
          )}
        </div>

        {/* Banks Grid */}
        <div className="grid grid-cols-1 gap-3.5">
          {banks.map(bank => {
            const lockedForViewer = !bank.canPractice;
            const isLoading = loadingBankId === bank.id;
            return (
              <div
                key={bank.id}
                className={`relative overflow-hidden rounded-3xl border-2 p-5 transition-all ${
                  lockedForViewer
                    ? 'bg-slate-50 border-rose-200/80'
                    : 'bg-white border-slate-200 hover:border-teal-300 shadow-xs'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-[220px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-extrabold">
                        {bank.moduleTag || '国培课程'}
                      </span>
                      {bank.isClassified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg classified-stamp text-[11px] font-black tracking-wider">
                          <Lock className="w-3 h-3" />绝密 · 启用前
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                          <Unlock className="w-3 h-3" />已解封 · 全员可刷
                        </span>
                      )}
                    </div>

                    <h4 className="text-base sm:text-lg font-black text-slate-900">{bank.title}</h4>
                    {bank.subtitle && <p className="text-xs text-slate-500">{bank.subtitle}</p>}

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold text-slate-600">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100">共 {bank.totalCount} 题</span>
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700">单选 {bank.singleCount}</span>
                      <span className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700">多选 {bank.multiCount}</span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">判断 {bank.judgeCount}</span>
                      {bank.simCounts && (
                        <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200/80">
                          拟真 {bank.simCounts.total} 题（单{bank.simCounts.single}×{bank.simCounts.singlePoints ?? 3} + 多{bank.simCounts.multi}×{bank.simCounts.multiPoints ?? 4} + 判{bank.simCounts.judge}×{bank.simCounts.judgePoints ?? 2} = {bank.simCounts.maxScore}分）
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    {lockedForViewer ? (
                      <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-right max-w-xs">
                        <div className="text-xs font-black text-rose-700 flex items-center sm:justify-end gap-1">
                          <Lock className="w-3.5 h-3.5" />
                          <span>绝密启用前 · 暂未开放刷题</span>
                        </div>
                        <div className="text-[11px] text-rose-600/90 mt-1">
                          须待社长开启并手动结束全班联机统考后自动解封
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => startPractice(bank, 'exam', scopeChoice)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black text-xs sm:text-sm shadow-sm cursor-pointer transition-all disabled:opacity-50"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>{isLoading ? '组卷中…' : `考试模式（${scopeChoice === 'sim' ? `拟真${bank.simCounts?.total || 35}题` : '全量'}）`}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => startPractice(bank, 'memorize', scopeChoice)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-black text-xs sm:text-sm cursor-pointer transition-all disabled:opacity-50"
                        >
                          <BookOpen className="w-4 h-4" />
                          <span>背题模式</span>
                        </button>
                      </div>
                    )}
                    {bank.isClassified && isAdmin && (
                      <span className="text-[11px] font-bold text-amber-700">
                        🛡️ 当前正使用社长特权提前预览/自刷绝密题库
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ===== ACTIVE PRACTICE / MEMORIZE SCREEN =====
  const visibleQuestions = activePaper.questions.filter(q => {
    if (moduleFilter !== '全部' && (q.module || '综合') !== moduleFilter) return false;
    if (onlyWrong && examReport && !examReport.wrongIds.has(q.id)) return false;
    return true;
  });

  const answeredCount = activePaper.questions.filter(q => (answers[q.id] || []).length > 0).length;

  // MEMORIZE MODE: Clean continuous scrollable card stream (super fast for review!)
  if (studyMode === 'memorize') {
    return (
      <div className="max-w-4xl mx-auto space-y-4 pb-8">
        <div className="sticky top-0 z-10 rounded-2xl bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xs px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={exitPaper}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />返回题库
            </button>
            <div>
              <div className="text-sm font-black text-slate-900">
                💡 背题模式 · {activePaper.bank.title}
              </div>
              <div className="text-[11px] text-slate-500">
                {activePaper.scope === 'sim' ? `拟真抽卷（${activePaper.questions.length}题）` : `全量题库（${activePaper.questions.length}题）`} · 当前显示 {visibleQuestions.length} 题
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllAnswers(v => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                showAllAnswers
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-amber-50 border-amber-300 text-amber-800'
              }`}
            >
              {showAllAnswers ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showAllAnswers ? '已展开全部答案（点切自测）' : '已遮住答案（点选即揭晓）'}</span>
            </button>
          </div>
        </div>

        {/* Module filter chips */}
        {modules.length > 2 && (
          <div className="flex items-center gap-1.5 flex-wrap px-1">
            <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
            {modules.map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setModuleFilter(m)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                  moduleFilter === m
                    ? 'bg-teal-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-teal-300'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-3">
          {visibleQuestions.map((q, idx) => {
            const picked = answers[q.id] || [];
            const revealed = showAllAnswers || Boolean(checkedIds[q.id]);
            return (
              <div key={q.id} className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-400">#{idx + 1}</span>
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${TYPE_COLOR[q.type]}`}>
                      {TYPE_LABEL[q.type]} · {q.examPoints}分
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">{q.module}</span>
                  </div>
                  {!showAllAnswers && !revealed && q.type === 'multi' && (
                    <button
                      type="button"
                      onClick={() => setCheckedIds(p => ({ ...p, [q.id]: true }))}
                      className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-xs font-bold cursor-pointer"
                    >
                      核对答案
                    </button>
                  )}
                </div>

                <div className="text-sm sm:text-base font-extrabold text-slate-900 leading-relaxed">{q.prompt}</div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, oi) => {
                    const letter = LETTERS[oi];
                    const isAns = q.answer.includes(letter);
                    const isPicked = picked.includes(letter);
                    let cls = 'bg-slate-50 border-slate-200 text-slate-700 hover:border-teal-300';
                    if (revealed) {
                      if (isAns) cls = 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold';
                      else if (isPicked && !isAns) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                    } else if (isPicked) {
                      cls = 'bg-teal-50 border-teal-500 text-teal-950 font-bold';
                    }
                    return (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => toggleChoice(q, letter)}
                        className={`text-left px-3 py-2.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2 cursor-pointer transition-all ${cls}`}
                      >
                        <span className={`w-5 h-5 rounded-md flex items-center justify-center text-xs font-black shrink-0 mt-0.5 ${
                          revealed && isAns ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-800'
                        }`}>
                          {letter}
                        </span>
                        <span className="flex-1">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {revealed && (
                  <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 leading-relaxed">
                    <span className="font-black text-emerald-700 mr-2">标准答案：{q.answer.join('')}</span>
                    {q.explanation && <span className="text-slate-700">｜解析：{q.explanation}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // EXAM MODE: Timed realistic exam with question navigator + grading sheet + wrong-only review!
  const safeIdx = Math.min(currentIdx, Math.max(0, visibleQuestions.length - 1));
  const curQ = visibleQuestions[safeIdx];

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-8">
      {/* Header Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-xs px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={exitPaper}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />退出考试
          </button>
          <div>
            <div className="text-sm font-black text-slate-900">
              📝 考试模式 · {activePaper.scope === 'sim' ? `拟真题库（${activePaper.questions.length}题 / ${activePaper.maxScore}分）` : `全量题库（${activePaper.questions.length}题）`}
            </div>
            <div className="text-[11px] text-slate-500">
              {activePaper.bank.title} · 已答 {answeredCount}/{activePaper.questions.length} 题
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!examSubmitted ? (
            <button
              type="button"
              onClick={() => {
                setExamSubmitted(true);
                setCurrentIdx(0);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-105 text-white font-black text-xs sm:text-sm shadow-sm cursor-pointer"
            >
              交卷判分（{answeredCount}/{activePaper.questions.length}）
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setOnlyWrong(v => !v);
                  setCurrentIdx(0);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  onlyWrong ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {onlyWrong ? '查看全部题目' : `只看错题（${examReport?.wrongIds.size || 0}）`}
              </button>
              <button
                type="button"
                onClick={() => startPractice(banks.find(b => b.id === activePaper.bank.id) || { ...activePaper.bank, canPractice: true }, 'exam', activePaper.scope)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />重新抽卷
              </button>
            </>
          )}
        </div>
      </div>

      {/* Exam Score Summary Banner after submission */}
      {examSubmitted && examReport && (
        <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white p-5 border border-teal-500/40 shadow-lg grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <div className="text-xs text-teal-300 font-bold">客观题总得分</div>
            <div className="text-3xl font-black text-amber-300">
              {examReport.totalScore} <span className="text-sm text-slate-300">/ {examReport.maxScore}</span>
            </div>
            <div className="text-[11px] text-slate-300">正确率 {examReport.accuracy}%（对 {examReport.correctCount}/{examReport.totalCount} 题）</div>
          </div>
          <div className="bg-white/5 rounded-2xl p-3 border border-white/10">
            <div className="text-[11px] text-sky-300 font-bold">单选题（{activePaper.blueprint?.single?.points ?? 3}分/题）</div>
            <div className="text-lg font-black">{examReport.byType.single.score} / {examReport.byType.single.max}</div>
            <div className="text-[11px] text-slate-400">对 {examReport.byType.single.correct}/{examReport.byType.single.total}</div>
          </div>
          <div className="bg-white/5 rounded-2xl p-3 border border-white/10">
            <div className="text-[11px] text-violet-300 font-bold">多选题（{activePaper.blueprint?.multi?.points ?? 4}分/题）</div>
            <div className="text-lg font-black">{examReport.byType.multi.score} / {examReport.byType.multi.max}</div>
            <div className="text-[11px] text-slate-400">对 {examReport.byType.multi.correct}/{examReport.byType.multi.total}</div>
          </div>
          <div className="bg-white/5 rounded-2xl p-3 border border-white/10">
            <div className="text-[11px] text-amber-300 font-bold">判断题（{activePaper.blueprint?.judge?.points ?? 2}分/题）</div>
            <div className="text-lg font-black">{examReport.byType.judge.score} / {examReport.byType.judge.max}</div>
            <div className="text-[11px] text-slate-400">对 {examReport.byType.judge.correct}/{examReport.byType.judge.total}</div>
          </div>
        </div>
      )}

      {/* Active Question View */}
      {curQ ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-black">
                第 {safeIdx + 1} / {visibleQuestions.length} 题
              </span>
              <span className={`px-2 py-0.5 rounded-lg text-xs font-extrabold border ${TYPE_COLOR[curQ.type]}`}>
                {TYPE_LABEL[curQ.type]} · {curQ.examPoints} 分
              </span>
              <span className="text-xs font-bold text-slate-500">{curQ.module}</span>
            </div>
          </div>

          <div className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed">
            {curQ.prompt}
          </div>

          <div className="space-y-2.5">
            {curQ.options.map((opt, idx) => {
              const letter = LETTERS[idx];
              const picked = (answers[curQ.id] || []).includes(letter);
              const isCorrect = curQ.answer.includes(letter);

              let cls = 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900';
              if (examSubmitted) {
                if (isCorrect) cls = 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-200';
                else if (picked && !isCorrect) cls = 'bg-rose-50 border-rose-400 text-rose-950';
                else cls = 'bg-slate-50 border-slate-200 text-slate-500';
              } else if (picked) {
                cls = 'bg-teal-600 border-teal-600 text-white shadow-sm';
              }

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={examSubmitted}
                  onClick={() => toggleChoice(curQ, letter)}
                  className={`w-full text-left min-h-[50px] px-4 py-3 rounded-2xl border-2 font-bold text-sm sm:text-base flex items-center gap-3 cursor-pointer transition-all disabled:cursor-default ${cls}`}
                >
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                    examSubmitted && isCorrect ? 'bg-emerald-600 text-white' :
                    examSubmitted && picked && !isCorrect ? 'bg-rose-600 text-white' :
                    !examSubmitted && picked ? 'bg-black/20 text-white' :
                    'bg-slate-200 text-slate-800'
                  }`}>
                    {letter}
                  </span>
                  <span className="flex-1">{opt}</span>
                  {!examSubmitted && picked && <Check className="w-4 h-4 shrink-0" />}
                  {examSubmitted && isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                  {examSubmitted && picked && !isCorrect && <XCircle className="w-5 h-5 text-rose-600 shrink-0" />}
                </button>
              );
            })}
          </div>

          {examSubmitted && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm space-y-1">
              <div className="font-black">
                你的作答：<span className={sameSet(answers[curQ.id], curQ.answer) ? 'text-emerald-600' : 'text-rose-600'}>
                  {(answers[curQ.id] || []).join('') || '未答'}
                </span>
                {'　｜　'}
                标准答案：<span className="text-emerald-700">{curQ.answer.join('')}</span>
              </div>
              {curQ.explanation && <div className="text-slate-600 leading-relaxed">💡 解析：{curQ.explanation}</div>}
            </div>
          )}

          {/* Prev / Next */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={safeIdx <= 0}
              onClick={() => setCurrentIdx(i => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-40"
            >
              上一题
            </button>
            <button
              type="button"
              disabled={safeIdx >= visibleQuestions.length - 1}
              onClick={() => setCurrentIdx(i => Math.min(visibleQuestions.length - 1, i + 1))}
              className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-40"
            >
              下一题
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-8 text-center font-bold text-emerald-800">
          🎉 太强了！本卷没有错题！
        </div>
      )}

      {/* Compact Answer Sheet Grid */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4">
        <div className="text-xs font-extrabold text-slate-500 mb-2.5">答题卡快速跳转</div>
        <div className="flex flex-wrap gap-1.5">
          {visibleQuestions.map((q, idx) => {
            const picked = (answers[q.id] || []).length > 0;
            const isCur = idx === safeIdx;
            const isRight = examSubmitted && sameSet(answers[q.id], q.answer);
            const isWrong = examSubmitted && !isRight;
            let cls = 'bg-slate-100 text-slate-600 border-slate-200';
            if (isRight) cls = 'bg-emerald-500 text-white border-emerald-600';
            else if (isWrong) cls = 'bg-rose-500 text-white border-rose-600';
            else if (picked) cls = 'bg-teal-600 text-white border-teal-600';

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`w-8 h-8 rounded-lg border text-xs font-black cursor-pointer transition-all ${cls} ${
                  isCur ? 'ring-2 ring-amber-400 scale-105' : ''
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
