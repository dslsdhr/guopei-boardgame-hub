import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Check,
  Download,
  Share2,
  Sparkles,
  Loader2
} from 'lucide-react';
import { formatPlayDateBadge, shortenClassName } from '../utils/dateUtils';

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

function loadImageSafe(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const str = String(text || '').trim();
  if (!str) return [];
  const lines = [];
  let line = '';
  for (const ch of str) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) {
        const last = lines[lines.length - 1];
        lines[lines.length - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
        return lines;
      }
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export default function ShareTableModal({ table, justCreated = false, onClose, notify }) {
  const [posterUrl, setPosterUrl] = useState('');
  const [generating, setGenerating] = useState(true);
  const [copiedText, setCopiedText] = useState(false);

  const shareUrl = useMemo(() => {
    const origin = window.location.origin;
    return `${origin}/?table=${table.id}`;
  }, [table.id]);

  const players = table.players || [];
  const remaining = Math.max(0, table.max_players - players.length);

  const shareMessage = useMemo(() => {
    const lines = [
      `🎲【国培桌游社 · 组局招募】${table.game_name}`
    ];
    if (table.tagline) {
      lines.push(`✨ ${table.tagline}`);
    }
    lines.push(`⏰ 时间：${formatPlayDateBadge(table.play_date)} ${table.start_hour}:00-${table.end_hour}:00`);
    const rolePart = table.special_role_title
      ? ` ｜ ${table.special_role_title}：${table.special_role_name || '虚位以待'}`
      : '';
    const srcLabel = table.game_source === '自备' && table.source_provider
      ? `自备(${table.source_provider})`
      : table.game_source;
    lines.push(`📦 来源：${srcLabel}${rolePart}`);
    const namesStr = players.length > 0 ? `（${players.map(p => p.member_name).join('、')}）` : '';
    if (remaining > 0) {
      lines.push(`💺 席位：已报 ${players.length}/${table.max_players} 人${namesStr}，还差 ${remaining} 人上车！`);
    } else {
      lines.push(`💺 席位：已凑齐 ${players.length}/${table.max_players} 人${namesStr}`);
    }
    if (table.notes) {
      lines.push(`📌 备注：${table.notes}`);
    }
    lines.push(`👉 点链接10秒选姓名直接入座：${shareUrl}`);
    return lines.join('\n');
  }, [table, players, remaining, shareUrl]);

  useEffect(() => {
    let cancelled = false;
    async function renderPoster() {
      setGenerating(true);
      try {
        const W = 720;
        const PAD = 32;
        const CARD_W = W - PAD * 2;
        const fontStack = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';

        // Load cover image + QR code in parallel
        const [coverImgRaw, qrDataUrl] = await Promise.all([
          loadImageSafe(table.cover_url),
          QRCode.toDataURL(shareUrl, {
            width: 280,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0f172a', light: '#ffffff' }
          })
        ]);
        const coverImg = coverImgRaw || (await loadImageSafe('/covers/cat_euro.jpg'));
        const qrImg = await loadImageSafe(qrDataUrl);

        // Measure dynamic heights on scratch canvas first
        const measureCanvas = document.createElement('canvas');
        const mctx = measureCanvas.getContext('2d');

        mctx.font = `bold 28px ${fontStack}`;
        const titleLines = wrapLines(mctx, table.game_name, 396, 2);

        mctx.font = `600 19px ${fontStack}`;
        const taglineLines = table.tagline ? wrapLines(mctx, `✨ ${table.tagline}`, CARD_W - 84, 3) : [];

        mctx.font = `500 18px ${fontStack}`;
        const notesLines = table.notes ? wrapLines(mctx, `📌 备注：${table.notes}`, CARD_W - 84, 2) : [];

        // Build seat chip items for layout measurement
        const seatItems = [
          ...players.map(p => ({
            type: 'filled',
            label: `${p.member_name} · ${shortenClassName(p.member_class)}`
          })),
          ...Array.from({ length: Math.min(remaining, 8) }, (_, i) => ({
            type: 'empty',
            label: remaining > 8 && i === 7 ? `+${remaining - 7} 空座待加入` : '＋ 虚位以待'
          }))
        ];

        mctx.font = `bold 18px ${fontStack}`;
        const chipRows = [];
        let curRow = [];
        let curW = 0;
        const maxChipRowW = CARD_W - 88;
        for (const item of seatItems) {
          const w = Math.ceil(mctx.measureText(item.label).width) + 32;
          if (curRow.length > 0 && curW + w + 10 > maxChipRowW) {
            chipRows.push(curRow);
            curRow = [item];
            curW = w;
          } else {
            curRow.push(item);
            curW += (curRow.length > 1 ? 10 : 0) + w;
          }
        }
        if (curRow.length > 0) chipRows.push(curRow);

        // Compute section heights
        const topBannerH = 88;
        const heroH = 196;
        const hasCallout = taglineLines.length > 0 || notesLines.length > 0;
        const calloutH = hasCallout
          ? 26 + taglineLines.length * 28 + (taglineLines.length > 0 && notesLines.length > 0 ? 8 : 0) + notesLines.length * 26
          : 0;
        const seatsBoxH = 66 + Math.max(1, chipRows.length) * 44 + 14;
        const footerH = 182;

        const cardH = 30 + heroH + (hasCallout ? 18 + calloutH : 0) + 22 + seatsBoxH + 26 + footerH;
        const totalH = topBannerH + cardH + 36;

        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = totalH;
        const ctx = canvas.getContext('2d');

        // 1. Rich Background Gradient
        const bgGrad = ctx.createLinearGradient(0, 0, W, totalH);
        bgGrad.addColorStop(0, '#0f172a');
        bgGrad.addColorStop(0.5, '#113c37');
        bgGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, totalH);

        // Decorative subtle glow circles
        ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
        ctx.beginPath();
        ctx.arc(W - 60, 70, 140, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(99, 102, 241, 0.10)';
        ctx.beginPath();
        ctx.arc(70, totalH - 80, 160, 0, Math.PI * 2);
        ctx.fill();

        // 2. Top Brand Header
        ctx.fillStyle = '#34d399';
        roundRect(ctx, PAD, 28, 12, 32, 6);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = `bold 26px ${fontStack}`;
        ctx.textBaseline = 'middle';
        ctx.fillText('国培桌游社 · 组局招募令', PAD + 22, 44);

        // Top-right Source Badge
        const srcText = table.game_source === '自备' && table.source_provider
          ? `自备 · ${table.source_provider}`
          : table.game_source === '待定'
          ? '来源待定 · 征集桌游'
          : '社内提供';
        ctx.font = `bold 18px ${fontStack}`;
        const srcW = Math.ceil(ctx.measureText(srcText).width) + 32;
        const srcX = W - PAD - srcW;
        ctx.fillStyle = table.game_source === '社内提供'
          ? '#059669'
          : table.game_source === '自备'
          ? '#4f46e5'
          : '#d97706';
        roundRect(ctx, srcX, 26, srcW, 36, 18);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(srcText, srcX + srcW / 2, 44);
        ctx.textAlign = 'left';

        // 3. Main White Ticket Card
        const cardY = topBannerH;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, PAD, cardY, CARD_W, cardH, 28);
        ctx.fill();
        ctx.restore();

        // 4. Hero Section (Cover + Title + Time + Host)
        let curY = cardY + 30;
        const coverX = PAD + 28;
        const coverSize = 176;

        ctx.save();
        roundRect(ctx, coverX, curY, coverSize, coverSize, 20);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.clip();
        if (coverImg) {
          const scale = Math.max(coverSize / coverImg.width, coverSize / coverImg.height);
          const sw = coverImg.width * scale;
          const sh = coverImg.height * scale;
          ctx.drawImage(coverImg, coverX + (coverSize - sw) / 2, curY + (coverSize - sh) / 2, sw, sh);
        } else {
          ctx.fillStyle = '#334155';
          ctx.fillRect(coverX, curY, coverSize, coverSize);
          ctx.fillStyle = '#94a3b8';
          ctx.font = `bold 24px ${fontStack}`;
          ctx.textAlign = 'center';
          ctx.fillText('桌游组局', coverX + coverSize / 2, curY + coverSize / 2);
          ctx.textAlign = 'left';
        }
        ctx.restore();

        // Subtle border around cover
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        roundRect(ctx, coverX, curY, coverSize, coverSize, 20);
        ctx.stroke();

        // Right column metadata
        const infoX = coverX + coverSize + 24;
        let infoY = curY + 4;

        // Category + Mahjong rule pills
        const catLabel = table.mahjong_rule ? `${table.category} · ${table.mahjong_rule}` : table.category;
        ctx.font = `bold 17px ${fontStack}`;
        const catW = Math.ceil(ctx.measureText(catLabel).width) + 24;
        ctx.fillStyle = '#eef2ff';
        roundRect(ctx, infoX, infoY, catW, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#4338ca';
        ctx.fillText(catLabel, infoX + 12, infoY + 15);

        infoY += 44;

        // Game Title
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 28px ${fontStack}`;
        for (const line of titleLines) {
          ctx.fillText(line, infoX, infoY + 14);
          infoY += 36;
        }

        infoY += 6;

        // Time Badge
        const timeStr = `⏰ ${formatPlayDateBadge(table.play_date)} ${table.start_hour}:00-${table.end_hour}:00`;
        ctx.font = `bold 19px ${fontStack}`;
        const timeW = Math.min(396, Math.ceil(ctx.measureText(timeStr).width) + 26);
        ctx.fillStyle = '#0f172a';
        roundRect(ctx, infoX, infoY, timeW, 36, 10);
        ctx.fill();
        ctx.fillStyle = '#6ee7b7';
        ctx.fillText(timeStr, infoX + 13, infoY + 18);

        infoY += 48;

        // Creator & Special Role
        const hostParts = [`桌主：${table.creator_name}`];
        if (table.special_role_title) {
          hostParts.push(`${table.special_role_title}：${table.special_role_name || '招募中'}`);
        }
        ctx.fillStyle = '#475569';
        ctx.font = `600 17px ${fontStack}`;
        const hostLine = wrapLines(ctx, hostParts.join('  ｜  '), 396, 1)[0] || '';
        ctx.fillText(hostLine, infoX, infoY + 10);

        curY += heroH;

        // 5. Tagline / Notes Callout Box
        if (hasCallout) {
          curY += 18;
          ctx.fillStyle = '#fffbeb';
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 2;
          roundRect(ctx, PAD + 28, curY, CARD_W - 56, calloutH, 16);
          ctx.fill();
          ctx.stroke();

          let textY = curY + 15;
          if (taglineLines.length > 0) {
            ctx.fillStyle = '#92400e';
            ctx.font = `bold 19px ${fontStack}`;
            for (const tl of taglineLines) {
              ctx.fillText(tl, PAD + 42, textY + 12);
              textY += 28;
            }
          }
          if (notesLines.length > 0) {
            if (taglineLines.length > 0) textY += 8;
            ctx.fillStyle = '#78350f';
            ctx.font = `500 18px ${fontStack}`;
            for (const nl of notesLines) {
              ctx.fillText(nl, PAD + 42, textY + 11);
              textY += 26;
            }
          }
          curY += calloutH;
        }

        // 6. Seats & Players Box
        curY += 22;
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        roundRect(ctx, PAD + 28, curY, CARD_W - 56, seatsBoxH, 18);
        ctx.fill();
        ctx.stroke();

        // Seats header
        const seatHdrY = curY + 28;
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 20px ${fontStack}`;
        const minHint = table.min_players !== table.max_players ? `（${table.min_players}人起开）` : '';
        ctx.fillText(`当前席位：${players.length} / ${table.max_players} 人${minHint}`, PAD + 46, seatHdrY);

        // Remaining badge on right
        const ctaSeatText = remaining > 0 ? `还差 ${remaining} 人 · 速来上车` : '已满员发车';
        ctx.font = `bold 17px ${fontStack}`;
        const ctaW = Math.ceil(ctx.measureText(ctaSeatText).width) + 26;
        const ctaX = PAD + CARD_W - 46 - ctaW;
        ctx.fillStyle = remaining > 0 ? '#ecfdf5' : '#fef3c7';
        roundRect(ctx, ctaX, seatHdrY - 15, ctaW, 30, 15);
        ctx.fill();
        ctx.fillStyle = remaining > 0 ? '#047857' : '#b45309';
        ctx.textAlign = 'center';
        ctx.fillText(ctaSeatText, ctaX + ctaW / 2, seatHdrY);
        ctx.textAlign = 'left';

        // Seat chips
        let chipY = curY + 56;
        ctx.font = `bold 18px ${fontStack}`;
        for (const row of chipRows) {
          let chipX = PAD + 44;
          for (const item of row) {
            const w = Math.ceil(ctx.measureText(item.label).width) + 30;
            if (item.type === 'filled') {
              ctx.fillStyle = '#ffffff';
              ctx.strokeStyle = '#10b981';
              ctx.lineWidth = 1.8;
              roundRect(ctx, chipX, chipY, w, 34, 10);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#065f46';
            } else {
              ctx.fillStyle = '#ffffff';
              ctx.strokeStyle = '#cbd5e1';
              ctx.setLineDash([5, 4]);
              ctx.lineWidth = 1.5;
              roundRect(ctx, chipX, chipY, w, 34, 10);
              ctx.fill();
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = '#64748b';
            }
            ctx.fillText(item.label, chipX + 15, chipY + 17);
            chipX += w + 10;
          }
          chipY += 44;
        }

        curY += seatsBoxH + 26;

        // 7. Perforated Ticket Divider + Semi-Circle Notches
        ctx.fillStyle = '#113433';
        ctx.beginPath();
        ctx.arc(PAD, curY, 13, -Math.PI / 2, Math.PI / 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(PAD + CARD_W, curY, 13, Math.PI / 2, (Math.PI * 3) / 2);
        ctx.fill();

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(PAD + 24, curY);
        ctx.lineTo(PAD + CARD_W - 24, curY);
        ctx.stroke();
        ctx.setLineDash([]);

        // 8. Bottom QR Code & Direct Join Instructions
        const qrSize = 136;
        const qrX = PAD + CARD_W - 34 - qrSize;
        const qrY = curY + 22;

        if (qrImg) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 2;
          roundRect(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 14);
          ctx.fill();
          ctx.stroke();
          ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        }

        const fLeftX = PAD + 36;
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 24px ${fontStack}`;
        ctx.fillText('长按识别二维码 · 秒速上桌报名', fLeftX, curY + 52);

        ctx.fillStyle = '#475569';
        ctx.font = `500 18px ${fontStack}`;
        ctx.fillText('打开直达本牌桌 → 选择「班级-姓名」即可占座', fLeftX, curY + 90);

        ctx.fillStyle = '#6366f1';
        ctx.font = `bold 17px ${fontStack}`;
        const urlShort = wrapLines(ctx, `直达链接：${shareUrl}`, CARD_W - qrSize - 90, 1)[0] || shareUrl;
        ctx.fillText(urlShort, fLeftX, curY + 128);

        if (!cancelled) {
          setPosterUrl(canvas.toDataURL('image/png'));
          setGenerating(false);
        }
      } catch (err) {
        console.error('Poster generation error:', err);
        if (!cancelled) setGenerating(false);
      }
    }
    renderPoster();
    return () => {
      cancelled = true;
    };
  }, [table, players, remaining, shareUrl]);

  const handleCopyText = async () => {
    try {
      await copyTextFallback(shareMessage);
      setCopiedText(true);
      notify?.('已复制群招人文案！去微信群直接粘贴即可', 'success');
      setTimeout(() => setCopiedText(false), 3000);
    } catch {
      notify?.('复制失败，请长按下方文字手动复制', 'error');
    }
  };

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const a = document.createElement('a');
    a.href = posterUrl;
    const safeName = String(table.game_name || '桌游组局').replace(/[\\/:*?"<>|]/g, '_');
    a.download = `国培桌游组局_${safeName}_${table.play_date}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify?.('海报图片已保存，可直接发到微信群！', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              {justCreated ? <Sparkles className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {justCreated ? '🎉 开桌成功！一键分享到微信群' : '分享牌桌招募海报到微信群'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                含桌游封面、时间、推荐语、实时空位与扫码直达二维码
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

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5 bg-slate-100/80">
          {/* Poster Image Container */}
          <div className="bg-slate-900/5 rounded-2xl p-2.5 flex flex-col items-center justify-center min-h-[280px]">
            {generating ? (
              <div className="py-16 flex flex-col items-center gap-2 text-slate-500 text-xs font-semibold">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                正在绘制高清微信招募海报...
              </div>
            ) : posterUrl ? (
              <img
                src={posterUrl}
                alt={`${table.game_name} 组局招募海报`}
                className="max-h-[48vh] w-auto rounded-2xl shadow-lg border border-slate-200/80 select-auto"
              />
            ) : (
              <div className="py-10 text-xs text-rose-600 font-semibold">
                海报生成失败，您仍可使用下方一键复制招人文案
              </div>
            )}
          </div>

          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] sm:text-xs text-emerald-900 font-medium text-center leading-relaxed">
            📱 <b>手机端</b>：长按上方海报图可直接<b>发送给微信群好友</b>或存图 ｜ 💻 <b>电脑端</b>：右键海报选<b>「复制图片」</b>即可去微信粘贴
          </div>

          {/* Primary Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyText}
              className={`py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer ${
                copiedText
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              {copiedText ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedText ? '已复制招人文案！' : '复制微信群招人文案'}
            </button>

            <button
              type="button"
              disabled={!posterUrl}
              onClick={handleDownloadPoster}
              className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-40"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              下载保存高清海报图
            </button>
          </div>

          {/* Copyable Text Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500">群招人文案预览（搭配海报一起发群效果更佳）：</span>
            </div>
            <pre className="text-[11px] sm:text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed select-all">
              {shareMessage}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
