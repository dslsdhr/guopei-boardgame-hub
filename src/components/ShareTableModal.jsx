import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Copy,
  Check,
  Share2,
  Sparkles,
  Link2,
  ArrowUpRight
} from 'lucide-react';
import {
  formatPlayDateBadge,
  getTableStartLabel
} from '../utils/dateUtils';

export function computeTableShareVersion(table) {
  if (!table) return '1';
  const raw = `${table.id}|${table.game_name}|${table.cover_url}|${table.play_date}|${getTableStartLabel(table)}|${(table.players || []).length}/${table.max_players}`;
  let h = 0;
  for (let i = 0; i < raw.length; i++) {
    h = ((h << 5) - h + raw.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

function copyTextFallback(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) resolve();
      else reject(new Error('copy failed'));
    } catch (err) {
      reject(err);
    }
  });
}

export default function ShareTableModal({ table, justCreated = false, onClose, notify }) {
  const [copiedMode, setCopiedMode] = useState(''); // '' | 'full' | 'url'
  const isMobile = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(ua)) return true;
    return typeof window !== 'undefined' && window.innerWidth < 640;
  }, []);

  const verTag = useMemo(() => computeTableShareVersion(table), [table]);

  const shareUrl = useMemo(() => {
    const origin = window.location.origin;
    return `${origin}/?table=${table.id}&v=${verTag}`;
  }, [table.id, verTag]);

  const absCoverUrl = useMemo(() => {
    const raw = table.cover_url || '/covers/cat_euro.jpg';
    const base = raw.startsWith('http') ? raw : `${window.location.origin}${raw}`;
    return base.includes('?') ? `${base}&v=${verTag}` : `${base}?v=${verTag}`;
  }, [table.cover_url, verTag]);

  const players = table.players || [];

  const cardTitle = useMemo(() => {
    return `【${formatPlayDateBadge(table.play_date)} ${getTableStartLabel(table)} · ${players.length}/${table.max_players}】${table.game_name}`;
  }, [table.play_date, table.max_players, table.game_name, players.length]);

  const cardDesc = useMemo(() => {
    const srcLabel = table.game_source === '自备' && table.source_provider
      ? `自备(${table.source_provider})`
      : table.game_source;
    const parts = [];
    if (table.tagline) parts.push(table.tagline);
    parts.push(`人数 ${players.length}/${table.max_players} · ${srcLabel} · 桌主 ${table.creator_name}`);
    if (table.notes) parts.push(table.notes);
    return parts.join(' ｜ ');
  }, [table, players.length]);

  const shareMessage = useMemo(() => {
    const lines = [`🎲 ${cardTitle}`];
    if (table.tagline) lines.push(`✨ ${table.tagline}`);
    const rolePart = table.special_role_title
      ? ` ｜ ${table.special_role_title}：${table.special_role_name || '招募中'}`
      : '';
    const srcLabel = table.game_source === '自备' && table.source_provider
      ? `自备(${table.source_provider})`
      : table.game_source;
    lines.push(`📦 来源：${srcLabel}${rolePart}`);
    const namesStr = players.length > 0 ? `（${players.map(p => p.member_name).join('、')}）` : '';
    lines.push(`💺 人数：${players.length}/${table.max_players}${namesStr}`);
    if (table.notes) lines.push(`📌 备注：${table.notes}`);
    lines.push(`👉 点击网页直达本桌报名：${shareUrl}`);
    return lines.join('\n');
  }, [cardTitle, table, players, shareUrl]);

  // Keep document.title, URL (?table=<id>&v=...), and the first 360x360 off-screen <img> locked onto THIS table
  // (Crucial: do NOT reset back to '/' when closing the modal, because many WeChat users tap "我知道了" first and THEN tap top-right "···"!)
  useEffect(() => {
    document.title = cardTitle;
    if (window.location.search !== `?table=${table.id}&v=${verTag}`) {
      window.history.replaceState({}, '', `/?table=${table.id}&v=${verTag}`);
    }

    let primaryThumb = document.getElementById('wx-share-primary-thumb');
    if (!primaryThumb) {
      primaryThumb = document.createElement('div');
      primaryThumb.id = 'wx-share-primary-thumb';
      document.body.insertBefore(primaryThumb, document.body.firstChild);
    } else if (primaryThumb !== document.body.firstChild) {
      document.body.insertBefore(primaryThumb, document.body.firstChild);
    }
    primaryThumb.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:320px;opacity:0.01;overflow:hidden;pointer-events:none;z-index:-1;';
    primaryThumb.innerHTML = `<img src="${absCoverUrl}" width="320" height="320" decoding="sync" loading="eager" style="display:block;width:320px;height:320px;" alt="" />`;
  }, [table.id, verTag, cardTitle, absCoverUrl]);

  const handleCopy = async mode => {
    try {
      await copyTextFallback(mode === 'url' ? shareUrl : shareMessage);
      setCopiedMode(mode);
      notify?.(
        mode === 'url' ? '已复制本桌专属网页链接！' : '已复制组局信息与网页链接，去微信群直接粘贴吧！',
        'success'
      );
      setTimeout(() => setCopiedMode(''), 3000);
    } catch {
      notify?.('复制失败，请手动复制下方内容', 'error');
    }
  };

  // MOBILE EXPERIENCE: Direct WeChat top-right "···" overlay guide
  if (isMobile) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs p-5 flex flex-col justify-between"
      >
        {/* Top-Right Pointer Aimed Directly at WeChat's "···" Menu */}
        <div className="flex justify-end pt-1 pr-1">
          <div
            onClick={e => e.stopPropagation()}
            className="bg-emerald-500 text-slate-950 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 font-extrabold text-sm animate-bounce"
          >
            <span>点击右上角「···」发送给微信群</span>
            <ArrowUpRight className="w-5 h-5 stroke-[2.8]" />
          </div>
        </div>

        {/* Center Clean Link Card Preview */}
        <div
          onClick={e => e.stopPropagation()}
          className="w-full max-w-sm mx-auto bg-white rounded-3xl p-5 shadow-2xl space-y-4"
        >
          <div className="text-center space-y-1">
            <div className="text-base font-extrabold text-slate-900">
              {justCreated ? '🎉 开桌成功！快喊群友上车' : '转发本桌链接到微信群'}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              已为您加载本桌专属分享卡片，请直接点击微信右上角 <b>「···」→「发送给朋友」</b> 转发：
            </p>
          </div>

          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                {cardTitle}
              </div>
              <div className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                {cardDesc}
              </div>
            </div>
            <img
              src={absCoverUrl}
              onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
              alt={table.game_name}
              className="w-14 h-14 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
          >
            我知道了
          </button>
        </div>

        <div />
      </div>
    );
  }

  // DESKTOP EXPERIENCE: Full Copy Text & Link Modal for PC WeChat
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              {justCreated ? <Sparkles className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">
                {justCreated ? '🎉 开桌成功！复制发到微信群' : '分享本桌到电脑端微信群'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                手机微信内可直接点右上角「···」转发卡片；电脑端请复制下方文字
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭分享窗口"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50">
          {/* Card Preview */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-xs flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                {cardTitle}
              </div>
              <div className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                {cardDesc}
              </div>
            </div>
            <img
              src={absCoverUrl}
              onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
              alt={table.game_name}
              className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-100"
            />
          </div>

          {/* Copyable Message + Link Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">电脑微信群招人文案（含直达链接）：</span>
              <button
                type="button"
                onClick={() => handleCopy('url')}
                className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                {copiedMode === 'url' ? '✓ 已复制纯链接' : '仅复制链接'}
              </button>
            </div>
            <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed select-all bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              {shareMessage}
            </pre>
          </div>

          <button
            type="button"
            onClick={() => handleCopy('full')}
            className={`w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer ${
              copiedMode === 'full'
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            {copiedMode === 'full' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedMode === 'full' ? '已复制！去电脑微信粘贴发送' : '一键复制文字 + 直达链接'}
          </button>
        </div>
      </div>
    </div>
  );
}
