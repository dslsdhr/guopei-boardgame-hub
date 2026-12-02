import React, { useState, useMemo } from 'react';
import { Users, Search, CheckCircle2, X } from 'lucide-react';

export default function LoginModal({ members, currentUser, onSelectUser, onLogout, onClose }) {
  const classes = useMemo(() => {
    const set = new Set(members.map(m => m.class_name));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [members]);

  const [selectedClass, setSelectedClass] = useState(currentUser?.class_name || classes[0] || '');
  const [keyword, setKeyword] = useState('');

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

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">国培桌游社 · 花名册登录</h2>
              <p className="text-xs text-slate-400">选择「班级 → 姓名」登录，即可组局报名与发帖回帖</p>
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

        <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="也可以直接输入姓名或班级快速查找..."
              className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {!keyword.trim() && (
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">第一步：选择所在班级（共 {classes.length} 个班级）</label>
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
          <div className="text-xs font-semibold text-slate-500 mb-2.5">
            {keyword.trim() ? `搜索结果（${filteredMembers.length}人）` : '第二步：点击您的姓名进入大厅'}
          </div>

          {filteredMembers.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              未找到匹配成员，请核对班级或联系社长添加花名册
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
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold shrink-0">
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
      </div>
    </div>
  );
}
