import { useState } from 'react';
import {
  Copy,
  Download,
  Lock,
  Monitor,
  Plus,
  ShieldCheck,
  Trash2,
  Trophy,
  Unlock,
  Upload
} from 'lucide-react';
import { BANK_IMPORT_TEMPLATE, quizAdminApi } from './quizApi';

export default function QuizAdminPanel({
  adminToken,
  onAdminLoginSuccess,
  banks,
  history,
  onBanksChanged,
  onLaunchProjection
}) {
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [showImport, setShowImport] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [moduleTag, setModuleTag] = useState('电力营销');
  const [status, setStatus] = useState('classified');
  const [defaultTime, setDefaultTime] = useState(20);
  const [jsonText, setJsonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function handleAdminLogin(e) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '密码错误');
      onAdminLoginSuccess(data.token);
      setPassword('');
    } catch (e2) {
      setAuthError(e2.message || '验证失败');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleToggleStatus(bank) {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const next = bank.isClassified ? 'open' : 'classified';
      await quizAdminApi(`banks/${encodeURIComponent(bank.id)}/status`, {
        method: 'POST',
        adminToken,
        body: { status: next }
      });
      setMsg(next === 'open' ? `已解封《${bank.title}》，全班同学现在可自主刷题！` : `已将《${bank.title}》重新设为“绝密启用前”！`);
      await onBanksChanged();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBank(bank) {
    if (!window.confirm(`确定要永久删除题库《${bank.title}》吗？`)) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await quizAdminApi(`banks/${encodeURIComponent(bank.id)}`, {
        method: 'DELETE',
        adminToken
      });
      setMsg(`已删除题库《${bank.title}》`);
      await onBanksChanged();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportBank(bank) {
    try {
      const res = await quizAdminApi(`banks/${encodeURIComponent(bank.id)}`, { adminToken });
      const blob = new Blob([JSON.stringify(res.bank.questions, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${bank.id}_questions.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleImportBank(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      let parsed;
      try {
        parsed = JSON.parse(jsonText.trim());
      } catch {
        throw new Error('题目 JSON 格式不正确，请检查引号、逗号或括号（可先点「填入示例模板」对照格式）');
      }
      const questions = Array.isArray(parsed) ? parsed : parsed?.questions;
      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error('请提供非空的题目数组 JSON');
      }
      const res = await quizAdminApi('banks', {
        method: 'POST',
        adminToken,
        body: {
          title: title.trim(),
          subtitle: subtitle.trim(),
          moduleTag: moduleTag.trim(),
          status,
          defaultQuestionTimeSec: Number(defaultTime) || 20,
          questions
        }
      });
      setMsg(`🎉 成功导入新题库《${res.bank.title}》（共 ${res.bank.totalCount} 题：单选 ${res.bank.singleCount} / 多选 ${res.bank.multiCount} / 判断 ${res.bank.judgeCount}）！`);
      setTitle('');
      setSubtitle('');
      setJsonText('');
      setShowImport(false);
      await onBanksChanged();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-black text-slate-900">社长管理与大屏控场验证</h3>
          <p className="text-xs text-slate-500">
            与桌游社主站共用同一套社长管理密码；验证后可开启投屏统考、提前自刷绝密题库及导入未来新题库。
          </p>
        </div>

        <form onSubmit={handleAdminLogin} className="space-y-3.5">
          <input
            type="password"
            required
            autoFocus
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="请输入社长管理密码"
            className="w-full px-4 py-3 rounded-2xl border border-slate-300 text-sm font-bold outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
          />
          {authError && (
            <div className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {authError}
            </div>
          )}
          <button
            type="submit"
            disabled={authBusy || !password}
            className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-sm cursor-pointer disabled:opacity-50"
          >
            {authBusy ? '验证中…' : '解锁社长管理权限'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-8">
      {/* Quick Action Hero */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white p-5 border border-teal-500/30 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
            <ShieldCheck className="w-4 h-4" />
            <span>社长权限已就绪（与主站同步）</span>
          </div>
          <h3 className="text-lg sm:text-xl font-black">大屏统考控场 & 可持续题库中心</h3>
          <p className="text-xs text-teal-200/80">
            支持随时新增每周课程题库、切换「绝密启用前」保密状态，并一键进入大屏投屏模式组织 50 人联机统考。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onLaunchProjection}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-105 text-slate-950 font-black text-sm shadow-lg cursor-pointer"
          >
            <Monitor className="w-4 h-4" />
            <span>进入大屏投屏控场</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport(v => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>导入新题库</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-rose-700">
          {err}
        </div>
      )}

      {/* Modular Bank Import Form */}
      {showImport && (
        <form onSubmit={handleImportBank} className="rounded-3xl bg-white border-2 border-teal-300 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-teal-600" />
              <span>新增 / 导入模块化题库</span>
            </h4>
            <button
              type="button"
              onClick={() => setJsonText(BANK_IMPORT_TEMPLATE)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />填入 JSON 示例模板
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">题库名称 *</label>
              <input
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="例如：电网调度核心知识点题库"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">所属课程标签</label>
              <input
                value={moduleTag}
                onChange={e => setModuleTag(e.target.value)}
                placeholder="例如：电力营销 · 电能计量"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">副标题/说明</label>
              <input
                value={subtitle}
                onChange={e => setSubtitle(e.target.value)}
                placeholder="简要说明覆盖章节"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">初始保密状态</label>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                >
                  <option value="classified">🔒 绝密启用前（默认）</option>
                  <option value="open">🔓 直接开放全员刷题</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">默认单题时长(秒)</label>
                <input
                  type="number"
                  min={8}
                  max={120}
                  value={defaultTime}
                  onChange={e => setDefaultTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-600 block mb-1">
              题目 JSON 数组 *（支持 single / multi / judge，今后可直接让 AI 按模板生成一键粘贴）
            </label>
            <textarea
              required
              rows={8}
              value={jsonText}
              onChange={e => setJsonText(e.target.value)}
              placeholder='[{"type":"single","module":"模块1","prompt":"题干","options":["A","B","C","D"],"answer":["A"],"explanation":"解析"}]'
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-xs outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs sm:text-sm font-black cursor-pointer disabled:opacity-50"
            >
              {busy ? '保存中…' : '确认导入题库'}
            </button>
          </div>
        </form>
      )}

      {/* Existing Banks List */}
      <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
        <h4 className="text-base font-black text-slate-900">题库列表与保密解封管理（共 {banks.length} 套）</h4>
        <div className="space-y-2.5">
          {banks.map(b => (
            <div key={b.id} className="rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-sm sm:text-base text-slate-900">{b.title}</span>
                  {b.isClassified ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md classified-stamp text-[11px] font-black">
                      <Lock className="w-3 h-3" />绝密启用前
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                      <Unlock className="w-3 h-3" />已开放刷题
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  共 {b.totalCount} 题（单选 {b.singleCount} · 多选 {b.multiCount} · 判断 {b.judgeCount}）
                  {b.unlockedAt && ` · 解封于 ${new Date(b.unlockedAt).toLocaleString('zh-CN')}`}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleStatus(b)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer border ${
                    b.isClassified
                      ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
                      : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                  }`}
                >
                  {b.isClassified ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{b.isClassified ? '手动解封刷题' : '重新设为绝密'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportBank(b)}
                  title="导出 JSON 备份"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busy || banks.length <= 1}
                  onClick={() => handleDeleteBank(b)}
                  title="删除题库"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-35"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Match History Hall of Fame */}
      {history.length > 0 && (
        <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
          <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span>历次全班统考荣誉记录</span>
          </h4>
          <div className="space-y-2">
            {history.map(m => (
              <div key={m.id} className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <div>
                  <span className="font-extrabold text-slate-900">{m.bankTitle}</span>
                  <span className="text-slate-500 ml-2">
                    {m.playerCount} 人参赛 · {m.questionCount} 题 · {new Date(m.endedAt).toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className="font-black text-amber-600">
                  🏆 冠军：{m.championName}（{m.championScore}）
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
