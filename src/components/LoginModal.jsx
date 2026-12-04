import React, { useState, useMemo } from 'react';
import { Users, Search, CheckCircle2, UserPlus, Loader2, X } from 'lucide-react';

export default function LoginModal({ members, currentUser, onSelectUser, onLogout, onClose }) {
  const classes = useMemo(() => {
    const set = new Set(members.map(m => m.class_name));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  }, [members]);

  const [mode, setMode] = useState('roster'); // 'roster' | 'guest'
  const [selectedClass, setSelectedClass] = useState(currentUser?.class_name || classes[0] || '');
  const [keyword, setKeyword] = useState('');

  // Guest registration state
  const [guestName, setGuestName] = useState('');
  const [guestClass, setGuestClass] = useState('');
  const [guestErr, setGuestErr] = useState('');
  const [registering, setRegistering] = useState(false);

  const filteredMembers = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (kw) {
      return members.filter(
        m => m.name.toLowerCase().includes(kw) || m.class_name.toLowerCase().includes(kw)
      );
    }
    const targetClass = selectedClass || classes[0] || '';
    return members.filter(m => m.class_name === targetClass);
  }, [members, selectedClass, keyword, classes]);

  const handleRegisterGuest = async e => {
    e.preventDefault();
    setGuestErr('');
    const trimmedName = guestName.trim();
    const trimmedClass = guestClass.trim() || '社外/其他班';
    if (trimmedName.length < 2) {
      setGuestErr('请输入您的姓名或常用称呼（至少 2 个字）');
      return;
    }
    setRegistering(true);
    try {
      const res = await fetch('/api/members/register-guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          class_name: trimmedClass
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setGuestErr(data.error || '注册失败，请稍后重试');
        setRegistering(false);
        return;
      }
      onSelectUser(data.member, { isNewGuest: !data.existed });
    } catch {
      setGuestErr('网络异常，请稍后重试');
      setRegistering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">国培桌游社 · 身份登录</h2>
              <p className="text-xs text-slate-400">社员选姓名直接登录，不在名单可快速注册游客</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {currentUser && onLogout && (
              <button
                onClick={onLogout}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                退出登录
              </button>
            )}
            {onClose && (
              <button
                onClick={onClose}
                aria-label="关闭登录窗口"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-100 border-b border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setMode('roster')}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'roster'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            社内花名册选择 ({members.length})
          </button>
          <button
            type="button"
            onClick={() => {
              if (keyword.trim() && !guestName) setGuestName(keyword.trim());
              setMode('guest');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'guest'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 text-sky-600" />
            不在列表？注册游客
          </button>
        </div>

        {mode === 'roster' ? (
          <>
            <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={keyword}
                  onChange={e => setKeyword(e.target.value)}
                  placeholder="直接输入姓名或班级快速查找..."
                  className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {!keyword.trim() && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                    第一步：选择所在班级（共 {classes.length} 个班级）
                  </label>
                  <select
                    value={selectedClass || classes[0] || ''}
                    onChange={e => setSelectedClass(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {classes.map(cls => (
                      <option key={cls} value={cls}>
                        {cls}（{members.filter(m => m.class_name === cls).length}人）
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-slate-500">
                  {keyword.trim() ? `搜索结果（${filteredMembers.length}人）` : '第二步：点击您的姓名进入大厅'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (keyword.trim() && !guestName) setGuestName(keyword.trim());
                    setMode('guest');
                  }}
                  className="text-xs font-bold text-sky-600 hover:text-sky-700 cursor-pointer"
                >
                  找不到名字？注册游客 →
                </button>
              </div>

              {filteredMembers.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-slate-500">未在当前花名册中找到匹配姓名</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (keyword.trim()) setGuestName(keyword.trim());
                      setMode('guest');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    用「{keyword.trim() || '游客'}」快速注册游客登录
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {filteredMembers.map(m => {
                    const isSelected = currentUser?.id === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => onSelectUser(m)}
                        className={`flex flex-col items-start p-3 rounded-xl border text-left transition-colors cursor-pointer min-h-[56px] ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/80 text-indigo-950'
                            : 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-slate-50'
                        }`}
                      >
                        <div className="w-full flex items-center justify-between gap-1">
                          <span className="font-bold text-sm text-slate-900 truncate">{m.name}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 w-full">
                          <span className="text-[11px] text-slate-500 truncate">{m.class_name}</span>
                          {m.role && m.role !== '普通成员' && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                                m.role === '游客'
                                  ? 'bg-sky-100 text-sky-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {m.role}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Self-Service Guest Registration Form */
          <form onSubmit={handleRegisterGuest} className="p-5 space-y-4 overflow-y-auto flex-1">
            <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-900 leading-relaxed">
              👋 欢迎来桌游社一起玩！填写姓名与所在班级即可<b>自助注册为「游客」身份</b>，立即报名上桌或发帖交流（后续若正式入社，社长可在后台一键将您转为正式社员）。
            </div>

            {guestErr && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {guestErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">您的姓名 *</label>
              <input
                type="text"
                required
                autoFocus
                maxLength={20}
                value={guestName}
                onChange={e => setGuestName(e.target.value)}
                placeholder="请输入真实姓名（方便同桌同学相认）"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                所在班级（可选填已有班级，或自行输入）
              </label>
              <input
                type="text"
                list="guest-class-suggestions"
                maxLength={30}
                value={guestClass}
                onChange={e => setGuestClass(e.target.value)}
                placeholder="如：数字化建运2班 / 外班同学（不填默认：社外/其他班）"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <datalist id="guest-class-suggestions">
                {classes.map(cls => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <span className="text-[11px] text-slate-400">快捷填入：</span>
                {['外班同学', '社外朋友'].map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setGuestClass(tag)}
                    className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-medium cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={registering}
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {registering ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              注册游客并立即进入大厅
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
