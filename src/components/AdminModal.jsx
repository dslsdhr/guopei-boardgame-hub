import React, { useState, useMemo } from 'react';
import PokerAdminCard from './poker/PokerAdminCard';
import {
  X,
  ShieldCheck,
  Users,
  Package,
  Upload,
  Download,
  Plus,
  Search,
  Trash2,
  Check,
  Loader2,
  KeyRound,
  Edit3
} from 'lucide-react';

const GAME_CATEGORIES = ['德美毛', '身份类', '狼人杀', '血染钟楼', '麻将', '扑克', '跑团', '剧本杀'];

export default function AdminModal({
  adminToken,
  onLoginSuccess,
  onLogoutAdmin,
  members,
  games,
  mahjongConfig,
  onRefresh,
  onClose
}) {
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [tab, setTab] = useState('games'); // 'games' | 'members' | 'excel'
  const [toast, setToast] = useState('');

  // Member form state
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState('ALL'); // 'ALL' | '游客' | '普通成员' | 'OFFICER'
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberClass, setNewMemberClass] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('普通成员');

  // Game form state
  const [gameSearch, setGameSearch] = useState('');
  const [showAddGame, setShowAddGame] = useState(false);
  const [editingGame, setEditingGame] = useState(null);
  const [gName, setGName] = useState('');
  const [gCategory, setGCategory] = useState('德美毛');
  const [gMinP, setGMinP] = useState(2);
  const [gMaxP, setGMaxP] = useState(4);
  const [gDur, setGDur] = useState('60-120分钟');
  const [gLockH, setGLockH] = useState(2);
  const [gStock, setGStock] = useState(1);
  const [gHolder, setGHolder] = useState('');
  const [gStatus, setGStatus] = useState('已入库');
  const [gIsAvail, setGIsAvail] = useState(true);
  const [gCover, setGCover] = useState('');
  const [gTagline, setGTagline] = useState('');
  const [gNotes, setGNotes] = useState('');
  const [coverResults, setCoverResults] = useState([]);
  const [searchingCover, setSearchingCover] = useState(false);

  // Mahjong config state
  const [mjStock, setMjStock] = useState(mahjongConfig?.clubStock ?? 1);
  const [mjLockH, setMjLockH] = useState(mahjongConfig?.lockHours ?? 2);

  // Excel & Password
  const [importMode, setImportMode] = useState('merge');
  const [uploading, setUploading] = useState(false);
  const [newAdminPw, setNewAdminPw] = useState('');

  const existingClasses = useMemo(
    () => Array.from(new Set(members.map(m => m.class_name))).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [members]
  );

  const showNotice = msg => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const apiAdmin = async (url, method, body) => {
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': adminToken
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    if (res.status === 401) {
      onLogoutAdmin();
      throw new Error('管理会话已过期，请重新输入密码');
    }
    if (!res.ok) throw new Error(data.error || '操作失败');
    return data;
  };

  const handleLogin = async e => {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginErr(data.error || '密码错误');
        return;
      }
      onLoginSuccess(data.token);
    } catch {
      setLoginErr('网络异常');
    }
  };

  const resetGameForm = (g = null) => {
    if (g) {
      setEditingGame(g);
      setGName(g.name);
      setGCategory(g.category);
      setGMinP(g.min_players);
      setGMaxP(g.max_players);
      setGDur(g.duration_text);
      setGLockH(g.lock_hours);
      setGStock(g.stock_count);
      setGHolder(g.holder || '');
      setGStatus(g.status || '已入库');
      setGIsAvail(Boolean(g.is_available));
      setGCover(g.cover_url || '');
      setGTagline(g.tagline || '');
      setGNotes(g.notes || '');
      setCoverResults([]);
      setShowAddGame(true);
    } else {
      setEditingGame(null);
      setGName('');
      setGCategory('德美毛');
      setGMinP(2);
      setGMaxP(4);
      setGDur('60-120分钟');
      setGLockH(2);
      setGStock(1);
      setGHolder('');
      setGStatus('已入库');
      setGIsAvail(true);
      setGCover('');
      setGTagline('');
      setGNotes('');
      setCoverResults([]);
      setShowAddGame(true);
    }
  };

  const handleSearchGameCover = async () => {
    if (!gName.trim()) return;
    setSearchingCover(true);
    try {
      const [gstoneRes, coverRes] = await Promise.all([
        fetch(`/api/gstone/lookup?q=${encodeURIComponent(gName.trim())}`).then(r => r.json()).catch(() => ({ items: [] })),
        fetch(`/api/covers/search?q=${encodeURIComponent(gName.trim())}`).then(r => r.json()).catch(() => ({ items: [] }))
      ]);
      const topGstone = gstoneRes?.items?.[0];
      if (topGstone) {
        if (topGstone.minPlayers) setGMinP(topGstone.minPlayers);
        if (topGstone.maxPlayers) setGMaxP(topGstone.maxPlayers);
        if (topGstone.durationText) setGDur(topGstone.durationText);
        if (topGstone.lockHours) setGLockH(topGstone.lockHours);
        if (topGstone.category) setGCategory(topGstone.category);
        if (topGstone.remoteCover) setGCover(topGstone.remoteCover);
      }
      const gstoneCovers = (gstoneRes?.items || [])
        .filter(it => it.remoteCover)
        .map(it => ({ remoteUrl: it.remoteCover, title: it.name }));
      const merged = [
        ...gstoneCovers,
        ...(coverRes.items || [])
      ];
      setCoverResults(merged.slice(0, 6));
      if (!topGstone?.remoteCover && merged.length > 0) setGCover(merged[0].remoteUrl);
    } finally {
      setSearchingCover(false);
    }
  };

  const handleSaveGame = async e => {
    e.preventDefault();
    try {
      const payload = {
        name: gName,
        category: gCategory,
        min_players: Number(gMinP),
        max_players: Number(gMaxP),
        duration_text: gDur,
        lock_hours: Number(gLockH),
        stock_count: Number(gStock),
        holder: gHolder,
        status: gIsAvail ? '已入库' : (gStatus === '已入库' ? '待采购' : gStatus),
        is_available: gIsAvail ? 1 : 0,
        cover_url: gCover,
        tagline: gTagline,
        notes: gNotes
      };
      if (editingGame) {
        await apiAdmin(`/api/admin/games/${editingGame.id}`, 'PUT', payload);
        showNotice(`已更新桌游《${gName}》`);
      } else {
        await apiAdmin('/api/admin/games', 'POST', payload);
        showNotice(`已新增桌游《${gName}》并自动匹配封面`);
      }
      setShowAddGame(false);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleToggleGameAvailable = async g => {
    try {
      const nextAvail = g.is_available ? 0 : 1;
      await apiAdmin(`/api/admin/games/${g.id}`, 'PUT', {
        is_available: nextAvail,
        status: nextAvail ? '已入库' : '暂未入库'
      });
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveMahjongSettings = async () => {
    try {
      await apiAdmin('/api/admin/settings', 'PUT', {
        mahjongClubStock: Number(mjStock),
        mahjongLockHours: Number(mjLockH)
      });
      showNotice('社内麻将配置已保存');
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleUpdateMemberRole = async (m, nextRole) => {
    try {
      await apiAdmin(`/api/admin/members/${m.id}`, 'PUT', {
        name: m.name,
        class_name: m.class_name,
        role: nextRole,
        preferred_category: m.preferred_category || '',
        notes: m.notes || ''
      });
      showNotice(`已将【${m.class_name} - ${m.name}】的身份修改为「${nextRole}」`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAddMember = async e => {
    e.preventDefault();
    if (!newMemberName.trim() || !newMemberClass.trim()) return;
    try {
      await apiAdmin('/api/admin/members', 'POST', {
        name: newMemberName.trim(),
        class_name: newMemberClass.trim(),
        role: newMemberRole
      });
      setNewMemberName('');
      showNotice(`已添加成员：${newMemberClass} - ${newMemberName}`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleExportExcel = async (mode = 'submit') => {
    try {
      const res = await fetch(`/api/admin/export-xlsx?mode=${mode}`, {
        headers: { 'X-Admin-Token': adminToken }
      });
      if (res.status === 401) {
        onLogoutAdmin();
        throw new Error('管理会话已过期，请重新输入密码');
      }
      if (!res.ok) throw new Error('导出失败，请稍后重试');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = mode === 'full'
        ? `桌游社成员花名册与物资表_${dateStr}.xlsx`
        : `国培桌游社成员花名册（上交版）_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice(mode === 'full' ? '已导出完整《花名册与物资表.xlsx》' : '已导出《成员花名册（上交版）.xlsx》');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleExcelFile = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const base64 = btoa(binary);
      const res = await apiAdmin('/api/admin/import-xlsx', 'POST', { base64, mode: importMode });
      showNotice(`同步成功：识别成员 ${res.membersImported} 人，物资 ${res.gamesImported} 项`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (!adminToken) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck className="w-5 h-5 text-amber-400" />
              社长管理验证
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleLogin} className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              输入管理密码后，可自由新增成员与桌游、一键开关物资入库状态、解锁满员麻将桌、或上传更新 Excel。
            </p>
            {loginErr && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                {loginErr}
              </div>
            )}
            <input
              type="password"
              autoFocus
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="请输入社长管理密码"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
            >
              进入管理模式
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredGames = games.filter(
    g => !gameSearch.trim() || g.name.toLowerCase().includes(gameSearch.toLowerCase()) || g.category.includes(gameSearch)
  );

  const guestCount = members.filter(m => m.role === '游客').length;
  const officerCount = members.filter(m => m.role && m.role !== '普通成员' && m.role !== '游客').length;
  const regularCount = members.length - guestCount - officerCount;

  const filteredMembers = members.filter(m => {
    if (memberRoleFilter === '游客' && m.role !== '游客') return false;
    if (memberRoleFilter === '普通成员' && m.role !== '普通成员') return false;
    if (memberRoleFilter === 'OFFICER' && (!m.role || m.role === '普通成员' || m.role === '游客')) return false;
    if (memberSearch.trim()) {
      const kw = memberSearch.trim().toLowerCase();
      if (!m.name.toLowerCase().includes(kw) && !m.class_name.toLowerCase().includes(kw) && !(m.role || '').includes(kw)) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-3xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold">社长管理控制台</h2>
              <p className="text-[11px] text-emerald-300">大厅内所有牌桌卡片也已同步开启「解锁/塞人/移人/删桌」按钮</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onLogoutAdmin();
                onClose();
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              退出管理态
            </button>
            <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-2 shrink-0">
          {[
            { id: 'games', label: `桌游库存管理 (${games.length})`, icon: Package },
            { id: 'members', label: `成员花名册 (${members.length})`, icon: Users },
            { id: 'excel', label: '导入导出 & 密码', icon: Upload }
          ].map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-white text-indigo-600 border-indigo-600'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {toast && (
          <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            {toast}
          </div>
        )}

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'games' && (
            <>
              {/* Club Mahjong Config Box */}
              <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="text-xs text-amber-950 space-y-0.5">
                  <div className="font-bold">🀄 社内麻将牌全局库存设置</div>
                  <div className="text-[11px] text-amber-800">第一个凑满 4 人的麻将桌将锁定用牌，超库存的同时间竞争桌自动关闭</div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-amber-900 flex items-center gap-1">
                    副数：
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={mjStock}
                      onChange={e => setMjStock(e.target.value)}
                      className="w-14 px-2 py-1 rounded-lg border border-amber-300 bg-white text-center font-bold"
                    />
                  </label>
                  <label className="text-xs font-semibold text-amber-900 flex items-center gap-1">
                    锁定时长(h)：
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={mjLockH}
                      onChange={e => setMjLockH(e.target.value)}
                      className="w-14 px-2 py-1 rounded-lg border border-amber-300 bg-white text-center font-bold"
                    />
                  </label>
                  <button
                    onClick={handleSaveMahjongSettings}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                  >
                    保存
                  </button>
                </div>
              </div>

              {/* Toolbar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={gameSearch}
                    onChange={e => setGameSearch(e.target.value)}
                    placeholder="搜索桌游名称或类型..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <button
                  onClick={() => resetGameForm(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  新增桌游物资
                </button>
              </div>

              {/* Add / Edit Game Form */}
              {showAddGame && (
                <form onSubmit={handleSaveGame} className="p-4 rounded-2xl bg-slate-50 border border-indigo-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-indigo-950">
                      {editingGame ? `编辑桌游：${editingGame.name}` : '新增单款社内桌游（自动联网抓封面）'}
                    </h3>
                    <button type="button" onClick={() => setShowAddGame(false)} className="text-xs text-slate-500 cursor-pointer">
                      收起
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2 flex gap-2">
                      <input
                        type="text"
                        required
                        value={gName}
                        onChange={e => setGName(e.target.value)}
                        placeholder="桌游名称（如：卡坦岛、血染钟楼）"
                        className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleSearchGameCover}
                        disabled={searchingCover}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {searchingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                        集石拉取
                      </button>
                    </div>
                    <select
                      value={gCategory}
                      onChange={e => setGCategory(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold"
                    >
                      {GAME_CATEGORIES.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {coverResults.length > 0 && (
                    <div className="grid grid-cols-6 gap-2">
                      {coverResults.map((c, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setGCover(c.remoteUrl)}
                          className={`rounded-lg overflow-hidden border-2 aspect-square cursor-pointer ${
                            gCover === c.remoteUrl ? 'border-indigo-600' : 'border-transparent'
                          }`}
                        >
                          <img src={c.remoteUrl} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <label className="text-[11px] text-slate-600">
                      最少人数
                      <input type="number" min={2} max={18} value={gMinP} onChange={e => setGMinP(e.target.value)} className="mt-0.5 w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs" />
                    </label>
                    <label className="text-[11px] text-slate-600">
                      最多人数
                      <input type="number" min={2} max={20} value={gMaxP} onChange={e => setGMaxP(e.target.value)} className="mt-0.5 w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs" />
                    </label>
                    <label className="text-[11px] text-slate-600">
                      锁定小时数
                      <input type="number" min={1} max={8} value={gLockH} onChange={e => setGLockH(e.target.value)} className="mt-0.5 w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs" />
                    </label>
                    <label className="text-[11px] text-slate-600">
                      库存副数
                      <input type="number" min={1} max={30} value={gStock} onChange={e => setGStock(e.target.value)} className="mt-0.5 w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs" />
                    </label>
                    <label className="text-[11px] text-slate-600 flex flex-col justify-end">
                      <span className="flex items-center gap-1.5 py-1.5 font-bold text-slate-800 cursor-pointer">
                        <input type="checkbox" checked={gIsAvail} onChange={e => setGIsAvail(e.target.checked)} className="accent-emerald-600 w-4 h-4" />
                        已入库可借
                      </span>
                    </label>
                  </div>

                  <input
                    type="text"
                    value={gTagline}
                    onChange={e => setGTagline(e.target.value)}
                    placeholder="✨ 一句话推荐语（开桌卡片展示吸引报名，如：类似于21点的刺激翻牌 / 技能版飞行棋）"
                    className="w-full px-3 py-2 bg-amber-50/60 border border-amber-300 rounded-xl text-xs"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={gHolder}
                      onChange={e => setGHolder(e.target.value)}
                      placeholder="持有人（选填，如：杜首良 / 社团公物）"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      value={gNotes}
                      onChange={e => setGNotes(e.target.value)}
                      placeholder="版本 / 扩展 / 备注说明"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                      {editingGame ? '保存修改' : '确认入库'}
                    </button>
                  </div>
                </form>
              )}

              {/* Games List */}
              <div className="space-y-2">
                {filteredGames.map(g => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src={g.cover_url} alt={g.name} className="w-11 h-11 rounded-lg object-cover shrink-0 bg-slate-200" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{g.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{g.category}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {g.min_players}-{g.max_players}人 · 锁{g.lock_hours}h · 库存 {g.stock_count} · {g.holder ? `持有人:${g.holder}` : g.status}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleToggleGameAvailable(g)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          g.is_available
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {g.is_available ? '已入库 ✓' : '未入库 (点此开启)'}
                      </button>
                      <button
                        onClick={() => resetGameForm(g)}
                        aria-label={`编辑 ${g.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={async () => {
                          if (window.confirm(`确定删除物资《${g.name}》吗？`)) {
                            await apiAdmin(`/api/admin/games/${g.id}`, 'DELETE');
                            onRefresh();
                          }
                        }}
                        aria-label={`删除 ${g.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'members' && (
            <>
              {/* Quick Add Member */}
              <form onSubmit={handleAddMember} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">快速新增社团成员（可直接选已有班级或输入新班级）</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div>
                    <input
                      type="text"
                      list="member-classes-datalist"
                      required
                      value={newMemberClass}
                      onChange={e => setNewMemberClass(e.target.value)}
                      placeholder="班级（如：电网设备2班）"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                    <datalist id="member-classes-datalist">
                      {existingClasses.map(c => <option key={c} value={c} />)}
                    </datalist>
                  </div>
                  <input
                    type="text"
                    required
                    value={newMemberName}
                    onChange={e => setNewMemberName(e.target.value)}
                    placeholder="成员姓名"
                    className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                  <select
                    value={newMemberRole}
                    onChange={e => setNewMemberRole(e.target.value)}
                    className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                  >
                    <option value="普通成员">普通成员</option>
                    <option value="游客">游客</option>
                    <option value="骨干">骨干</option>
                    <option value="副社长">副社长</option>
                    <option value="社长">社长</option>
                  </select>
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    添加成员
                  </button>
                </div>
              </form>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={e => setMemberSearch(e.target.value)}
                    placeholder="搜索姓名或班级..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleExportExcel('submit')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  导出上交版花名册 (.xlsx)
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'ALL', label: `全部 (${members.length})` },
                  { id: '游客', label: `游客 (${guestCount})` },
                  { id: '普通成员', label: `正式社员 (${regularCount})` },
                  { id: 'OFFICER', label: `社团骨干 (${officerCount})` }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemberRoleFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      memberRoleFilter === f.id
                        ? f.id === '游客'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-900 text-white'
                        : f.id === '游客' && guestCount > 0
                        ? 'bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                {filteredMembers.map(m => {
                  const roleVal = m.role || '普通成员';
                  const selectStyle =
                    roleVal === '游客'
                      ? 'bg-sky-50 text-sky-700 border-sky-300'
                      : roleVal === '普通成员'
                      ? 'bg-slate-50 text-slate-700 border-slate-200'
                      : roleVal === '骨干'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                      : 'bg-amber-50 text-amber-900 border-amber-300';
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-white">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {m.name}
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500">{m.class_name}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`修改 ${m.name} 身份`}
                          value={roleVal}
                          onChange={e => handleUpdateMemberRole(m, e.target.value)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 ${selectStyle}`}
                        >
                          <option value="游客">游客</option>
                          <option value="普通成员">普通成员</option>
                          <option value="骨干">骨干</option>
                          <option value="副社长">副社长</option>
                          <option value="社长">社长</option>
                        </select>
                        <button
                          onClick={async () => {
                            if (window.confirm(`确定从花名册移除【${m.class_name} - ${m.name}】吗？`)) {
                              await apiAdmin(`/api/admin/members/${m.id}`, 'DELETE');
                              onRefresh();
                            }
                          }}
                          aria-label={`移除 ${m.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'excel' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-emerald-600" />
                  导出服务器最新花名册与物资表（含网页新增成员）
                </h3>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  实时导出当前数据库全部 <strong>{members.length} 名成员</strong> 与 <strong>{games.length} 项桌游物资</strong>。上交版按「社长/副社长/骨干 → 班级顺序」排版，可直接上交；完整版包含双工作表，可用于存档或二次编辑同步。
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleExportExcel('submit')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    导出上交版花名册 (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportExcel('full')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    导出完整花名册与物资表 (.xlsx)
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-indigo-600" />
                  上传《桌游社成员花名册与物资表.xlsx》批量同步
                </h3>
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                      className="accent-indigo-600"
                    />
                    增量合并（推荐，保留网页手动添加的数据）
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-rose-700">
                    <input
                      type="radio"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="accent-rose-600"
                    />
                    全量覆盖重置
                  </label>
                </div>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? '正在解析同步中...' : '选择 .xlsx 文件上传同步'}
                  <input type="file" accept=".xlsx,.xls" onChange={handleExcelFile} className="hidden" disabled={uploading} />
                </label>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  修改社长管理密码
                </h3>
                <div className="flex gap-2 max-w-sm">
                  <input
                    type="password"
                    value={newAdminPw}
                    onChange={e => setNewAdminPw(e.target.value)}
                    placeholder="输入新管理密码（至少4位）"
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs"
                  />
                  <button
                    onClick={async () => {
                      try {
                        const r = await apiAdmin('/api/admin/password', 'POST', { newPassword: newAdminPw });
                        onLoginSuccess(r.token);
                        setNewAdminPw('');
                        showNotice('社长管理密码修改成功！');
                      } catch (err) {
                        alert(err.message);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    更新密码
                  </button>
                </div>
              </div>
              <PokerAdminCard apiAdmin={apiAdmin} showNotice={showNotice}/>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
