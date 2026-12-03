import React, { useState, useMemo } from 'react';
import {
  X,
  Package,
  Search,
  Plus,
  Sparkles,
  Users,
  Clock,
  CheckCircle2,
  Loader2,
  ImagePlus,
  Trash2,
  Play
} from 'lucide-react';

const FILTER_TABS = [
  { id: 'AVAILABLE', label: '已入库可玩' },
  { id: 'ALL', label: '全部清单' },
  { id: '毛线', label: '毛线聚会' },
  { id: '德式', label: '德式策略' },
  { id: '身份类', label: '身份推理' },
  { id: 'OTHER', label: '棋牌/跑团' },
  { id: 'PENDING', label: '待采购心愿单' }
];

const UPLOAD_CATEGORIES = [
  { label: '毛线聚会（归入德美毛）', category: '德美毛', sub: '毛线' },
  { label: '德式/美式策略（归入德美毛）', category: '德美毛', sub: '德式' },
  { label: '身份推理（阿瓦隆/三国杀等）', category: '身份类', sub: '身份类' },
  { label: '狼人杀', category: '狼人杀', sub: '狼人杀' },
  { label: '血染钟楼', category: '血染钟楼', sub: '血染钟楼' },
  { label: '麻将', category: '麻将', sub: '麻将' },
  { label: '扑克', category: '扑克', sub: '扑克' },
  { label: '跑团 TRPG', category: '跑团', sub: '跑团' },
  { label: '剧本杀', category: '剧本杀', sub: '剧本杀' }
];

export default function InventoryModal({
  games,
  currentUser,
  isAdmin,
  ensureLoggedIn,
  onOpenCreateWithGame,
  onRefresh,
  notify,
  onClose
}) {
  const [mode, setMode] = useState('browse'); // 'browse' | 'contribute'
  const [filterTab, setFilterTab] = useState('AVAILABLE');
  const [keyword, setKeyword] = useState('');

  // Contribute / Gstone lookup state
  const [searchQuery, setSearchQuery] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [gstoneCandidates, setGstoneCandidates] = useState([]);

  const [name, setName] = useState('');
  const [catIdx, setCatIdx] = useState(0);
  const [minPlayers, setMinPlayers] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(5);
  const [durationText, setDurationText] = useState('20-40分钟');
  const [lockHours, setLockHours] = useState(1);
  const [stockCount, setStockCount] = useState(1);
  const [tagline, setTagline] = useState('');
  const [notes, setNotes] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [extraCovers, setExtraCovers] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const availableCount = useMemo(() => games.filter(g => g.is_available).length, [games]);

  const filteredGames = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return games.filter(g => {
      if (filterTab === 'AVAILABLE' && !g.is_available) return false;
      if (filterTab === 'PENDING' && g.is_available) return false;
      if (filterTab === '毛线' && g.sub_category !== '毛线') return false;
      if (filterTab === '德式' && g.sub_category !== '德式') return false;
      if (filterTab === '身份类' && !['身份类', '狼人杀', '血染钟楼'].includes(g.category)) return false;
      if (filterTab === 'OTHER' && !['麻将', '扑克', '跑团', '剧本杀'].includes(g.category)) return false;

      if (kw) {
        const hay = `${g.name} ${g.tagline || ''} ${g.holder || ''} ${g.sub_category || ''} ${g.notes || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [games, filterTab, keyword]);

  const handleSwitchContribute = () => {
    if (!ensureLoggedIn()) return;
    setMode('contribute');
  };

  const handleGstoneLookup = async e => {
    if (e) e.preventDefault();
    const q = (searchQuery || name).trim();
    if (!q) {
      notify('请先输入桌游名称再从集石拉取', 'error');
      return;
    }
    setLookingUp(true);
    setGstoneCandidates([]);
    try {
      const res = await fetch(`/api/gstone/lookup?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const items = data.items || [];
      setGstoneCandidates(items);
      if (items.length > 0) {
        applyCandidate(items[0]);
      } else {
        setName(q);
        notify('未查到集石条目，您可以直接手动填写信息上传', 'info');
      }
    } catch {
      notify('拉取超时，您可以直接手动填写信息上传', 'error');
    } finally {
      setLookingUp(false);
    }
  };

  const applyCandidate = item => {
    setName(item.name || searchQuery.trim());
    setMinPlayers(Math.max(2, item.minPlayers || 2));
    setMaxPlayers(Math.max(item.minPlayers || 2, item.maxPlayers || 4));
    setDurationText(item.durationText || '30-60分钟');
    setLockHours(item.lockHours || 1);
    if (item.remoteCover) setCoverUrl(item.remoteCover);

    const foundIdx = UPLOAD_CATEGORIES.findIndex(
      c => c.sub === item.subCategory || c.category === item.category
    );
    if (foundIdx !== -1) setCatIdx(foundIdx);
  };

  const handleSearchMoreCovers = async () => {
    const q = (name || searchQuery).trim();
    if (!q) return;
    setLookingUp(true);
    try {
      const res = await fetch(`/api/covers/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setExtraCovers(data.items || []);
      if (data.items?.[0]?.remoteUrl) setCoverUrl(data.items[0].remoteUrl);
    } finally {
      setLookingUp(false);
    }
  };

  const handleLocalCoverUpload = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        setCoverUrl(dataUrl);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmitContribution = async e => {
    e.preventDefault();
    if (!ensureLoggedIn()) return;
    if (!name.trim()) {
      notify('请填写桌游名称', 'error');
      return;
    }
    setSubmitting(true);
    try {
      // If coverUrl is a base64 data URL, upload via forum/cover or convert on backend? Let's support both URL & dataURL!
      let finalCover = coverUrl;
      if (coverUrl.startsWith('data:image/')) {
        // Save via a lightweight cover upload or pass directly
        finalCover = '';
      }
      const chosenCat = UPLOAD_CATEGORIES[catIdx] || UPLOAD_CATEGORIES[0];
      const res = await fetch('/api/games/contribute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentUser.id,
          name: name.trim(),
          category: chosenCat.category,
          sub_category: chosenCat.sub,
          min_players: Number(minPlayers),
          max_players: Number(maxPlayers),
          duration_text: durationText.trim() || `${lockHours * 30}分钟`,
          lock_hours: Number(lockHours),
          stock_count: Number(stockCount),
          tagline: tagline.trim(),
          notes: notes.trim(),
          cover_url: finalCover,
          cover_base64: coverUrl.startsWith('data:image/') ? coverUrl : ''
        })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '上传失败', 'error');
        return;
      }
      notify(
        data.merged === 'pooled'
          ? `已合并入库！《${name}》当前社内共享共 ${data.stockCount} 盒`
          : `感谢共享！《${name}》已加入社内桌游库`,
        'success'
      );
      setSearchQuery('');
      setName('');
      setTagline('');
      setNotes('');
      setCoverUrl('');
      setGstoneCandidates([]);
      setExtraCovers([]);
      setMode('browse');
      setFilterTab('AVAILABLE');
      onRefresh();
    } catch {
      notify('网络异常，请重试', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMine = async g => {
    if (!window.confirm(`确定从桌游库撤回您上传的《${g.name}》吗？`)) return;
    const res = await fetch(`/api/games/${g.id}/mine`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: currentUser?.id })
    });
    if (res.ok) {
      notify(`已撤回《${g.name}》`, 'info');
      onRefresh();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-4xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold truncate">
                社内桌游库存与图鉴
              </h2>
              <p className="text-xs text-slate-400 truncate">
                立即可玩 {availableCount} 款 · 总收录 {games.length} 款 · 支持社员共享自带桌游
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'browse' ? (
              <button
                type="button"
                onClick={handleSwitchContribute}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                上传我有的桌游
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode('browse')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                返回库存列表
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭桌游库存窗口"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {mode === 'browse' ? (
          <>
            {/* Search & Category Filter */}
            <div className="p-3.5 sm:px-5 border-b border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={keyword}
                  onChange={e => setKeyword(e.target.value)}
                  placeholder="搜索桌游名称、推荐语（如 21点 / 飞行棋）、持有人..."
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {FILTER_TABS.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilterTab(t.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                      filterTab === t.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Inventory Grid */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              {filteredGames.length === 0 ? (
                <div className="py-14 text-center text-slate-400 text-sm">
                  没有找到匹配的桌游，试试切换上方分类或上传你自己的桌游吧！
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {filteredGames.map(g => {
                    const isMine =
                      currentUser &&
                      (g.contributor_member_id === currentUser.id || g.holder === currentUser.name);

                    return (
                      <div
                        key={g.id}
                        className={`rounded-2xl border p-3 flex gap-3 transition-shadow hover:shadow-sm ${
                          g.is_available
                            ? 'bg-white border-slate-200'
                            : 'bg-slate-50/80 border-slate-200/70 opacity-85'
                        }`}
                      >
                        <img
                          src={g.cover_url}
                          alt={g.name}
                          loading="lazy"
                          onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-200"
                        />

                        <div className="min-w-0 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-1.5">
                              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug line-clamp-1">
                                {g.name}
                              </h3>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                  g.is_available
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {g.is_available
                                  ? g.stock_count > 1
                                    ? `已入库·${g.stock_count}盒`
                                    : '已入库'
                                  : g.status || '待采购'}
                              </span>
                            </div>

                            {/* Catchy Tagline */}
                            {g.tagline && (
                              <p className="mt-1 text-[11px] sm:text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/70 rounded-lg px-2 py-1 leading-snug line-clamp-2">
                                ✨ {g.tagline}
                              </p>
                            )}
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                            <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                {g.sub_category || g.category}
                              </span>
                              <span>{Math.max(2, g.min_players)}-{g.max_players}人</span>
                              <span>· {g.duration_text}</span>
                              {g.holder && <span className="text-indigo-600 font-semibold">· 持有:{g.holder}</span>}
                            </div>

                            <div className="flex items-center gap-1">
                              {Boolean(g.is_available) && onOpenCreateWithGame && (
                                <button
                                  type="button"
                                  onClick={() => onOpenCreateWithGame(g)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  用它开桌
                                </button>
                              )}
                              {isMine && g.contributor_member_id === currentUser?.id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMine(g)}
                                  title="撤回我上传的桌游"
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Contribute / Upload Own Board Game Form with Gstone Auto-Pull */
          <form onSubmit={handleSubmitContribution} className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
            <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs sm:text-sm font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  第一步：输入桌游名，自动从「集石」拉取人数与封面
                </div>
                <span className="text-[11px] text-indigo-700 font-semibold">
                  共享人：{currentUser?.name}
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleGstoneLookup();
                    }
                  }}
                  placeholder="输入桌游名称（如：璀璨宝石、卡坦岛、瞎掰王...）"
                  className="flex-1 px-3.5 py-2.5 bg-white border border-indigo-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  disabled={lookingUp}
                  onClick={handleGstoneLookup}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {lookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  从集石拉取
                </button>
              </div>

              {gstoneCandidates.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-indigo-900">
                    检索到以下结果（点击切换自动填入，下方所有信息均可手动修改）：
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {gstoneCandidates.map((item, idx) => {
                      const selected = name === item.name && coverUrl === item.remoteCover;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => applyCandidate(item)}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border text-left cursor-pointer ${
                            selected
                              ? 'bg-white border-indigo-600 ring-2 ring-indigo-300'
                              : 'bg-white/80 border-slate-200 hover:bg-white'
                          }`}
                        >
                          {item.remoteCover && (
                            <img src={item.remoteCover} alt={item.name} className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-200" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {item.minPlayers}-{item.maxPlayers}人 · {item.durationText}
                            </div>
                            <span className="inline-block text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-bold mt-0.5">
                              {item.source}
                            </span>
                          </div>
                          {selected && <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Editable Fields */}
            <div className="space-y-3.5 bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-bold text-slate-700">第二步：核对或修改桌游详情</div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">桌游名称 *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="桌游中文/英文名"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">桌游分类</label>
                  <select
                    value={catIdx}
                    onChange={e => setCatIdx(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white"
                  >
                    {UPLOAD_CATEGORIES.map((c, idx) => (
                      <option key={idx} value={idx}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">最少人数（≥2）</label>
                  <input
                    type="number"
                    min={2}
                    max={18}
                    value={minPlayers}
                    onChange={e => setMinPlayers(Math.max(2, Number(e.target.value)))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">最多人数</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={maxPlayers}
                    onChange={e => setMaxPlayers(Math.max(minPlayers, Number(e.target.value)))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">单局时长描述</label>
                  <input
                    type="text"
                    value={durationText}
                    onChange={e => setDurationText(e.target.value)}
                    placeholder="如 30-60分钟"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">占用库存小时数</label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={lockHours}
                    onChange={e => setLockHours(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  一句话推荐语 / 安利词（选填，开桌时展示在牌桌上吸引同学报名！）
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={tagline}
                  onChange={e => setTagline(e.target.value)}
                  placeholder="例如：桌游版21点刺激翻牌 / 技能版欢乐飞行棋，新手3分钟上手！"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">版本 / 扩展 / 备注说明（选填）</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder="如：中文豪华版含全扩、带牌套..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">提供数量（盒/副）</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={stockCount}
                    onChange={e => setStockCount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
              </div>

              {/* Cover Preview & Manual Override */}
              <div className="pt-1 flex items-center gap-4 flex-wrap">
                {coverUrl ? (
                  <img src={coverUrl} alt="封面预览" className="w-20 h-20 rounded-xl object-cover border border-slate-300 bg-slate-100" />
                ) : (
                  <div className="w-20 h-20 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400">
                    自动配图
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700">桌游封面图（可自由更换）</div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleSearchMoreCovers}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      联网搜更多封面
                    </button>
                    <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      本地上传图片
                      <input type="file" accept="image/*" onChange={handleLocalCoverUpload} className="hidden" />
                    </label>
                  </div>
                </div>
              </div>

              {extraCovers.length > 0 && (
                <div className="grid grid-cols-6 gap-2 pt-1">
                  {extraCovers.map((c, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCoverUrl(c.remoteUrl)}
                      className={`rounded-lg overflow-hidden border-2 aspect-square cursor-pointer ${
                        coverUrl === c.remoteUrl ? 'border-indigo-600' : 'border-transparent'
                      }`}
                    >
                      <img src={c.remoteUrl} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setMode('browse')}
                className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                确认共享入库
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
