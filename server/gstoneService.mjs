import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchCoversOnline, cacheRemoteImage } from './coverSearch.mjs';
import { normalizeCategory, parseLockHours } from './excelSync.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.join(__dirname, 'gstoneIndex.json');

const HOT_SIDEBAR_IDS = new Set([
  '550', '563', '715', '760', '1170', '1305', '4320', '13275', '24495', '29568',
  '41543', '45745', '48064', '38940'
]);

export function loadGstoneIndex() {
  if (!fs.existsSync(INDEX_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export function saveGstoneIndex(idxObj) {
  fs.writeFileSync(INDEX_PATH, JSON.stringify(idxObj, null, 2), 'utf8');
}

export async function fetchGstoneGameById(gstoneId) {
  try {
    const res = await fetch(`https://www.gstonegames.com/game/info-${gstoneId}.html`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return null;
    const html = await res.text();

    const zhName = ((html.match(/<div class="details-title">[\s\S]*?<h2><a>([\s\S]*?)<\/a><\/h2>/) || [])[1] || '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!zhName) return null;

    const enName = ((html.match(/<div class="details-title">[\s\S]*?<h3><a>([\s\S]*?)<\/a><\/h3>/) || [])[1] || '')
      .replace(/<[^>]+>/g, '')
      .trim();

    const coverMatch = html.match(/class="game_logo_preview"[\s\S]*?<img[^>]+src=["']([^"']+)["']/i);
    let remoteCover = '';
    if (coverMatch && coverMatch[1]) {
      remoteCover = coverMatch[1].startsWith('//') ? `https:${coverMatch[1]}` : coverMatch[1];
      if (remoteCover.includes('oss.gstonegames.com')) {
        const cleanBase = remoteCover.split('?')[0];
        remoteCover = `${cleanBase}?x-oss-process=image/resize,m_pad,h_480,w_480,color_FFFFFF/quality,q_85/format,jpg`;
      }
    }

    // Parse playerNumList Vue object
    let minPlayers = 2;
    let maxPlayers = 4;
    const pListMatch = html.match(/playerNumList:\s*(\{[^}]+\})/);
    if (pListMatch) {
      try {
        const pMap = JSON.parse(pListMatch[1]);
        const supported = Object.entries(pMap)
          .filter(([, val]) => Number(val) > 0)
          .map(([k]) => Number(k))
          .filter(n => Number.isFinite(n) && n >= 1);
        if (supported.length > 0) {
          minPlayers = Math.max(2, Math.min(...supported));
          maxPlayers = Math.max(minPlayers, Math.max(...supported));
        }
      } catch {}
    }

    // Parse play time
    let durationText = '';
    const totalTimeMatch = html.match(/<p>\s*(?:游戏时长|总时长|时长)[：:]\s*([^<]+)<\/p>/);
    const perPlayerMatch = html.match(/<p>\s*人均时长[：:]\s*(\d+)\s*分钟\/人\s*<\/p>/);
    if (totalTimeMatch) {
      durationText = totalTimeMatch[1].trim();
    } else if (perPlayerMatch) {
      const perMin = Number(perPlayerMatch[1]);
      if (perMin <= 10) {
        durationText = `${Math.max(15, perMin * minPlayers)}-${Math.max(20, Math.min(60, perMin * Math.min(maxPlayers, 5)))}分钟`;
      } else {
        durationText = `${perMin * minPlayers}-${perMin * Math.min(maxPlayers, 4)}分钟`;
      }
    } else {
      durationText = '30-60分钟';
    }

    // Parse Gstone category tags
    const catBlock = ((html.match(/<div class="details-title">[\s\S]*?<p>([\s\S]*?)<\/p>/) || [])[1] || '');
    const gstoneTags = [...catBlock.matchAll(/<a[^>]*>([^<]+)<\/a>/g)].map(m => m[1].trim());
    let rawType = '毛线';
    if (gstoneTags.some(t => t.includes('德式') || t.includes('策略') || t.includes('战棋'))) rawType = '德式';
    else if (gstoneTags.some(t => t.includes('美式'))) rawType = '德式';
    else if (gstoneTags.some(t => t.includes('阵营') || t.includes('身份'))) rawType = '身份类';
    else if (gstoneTags.some(t => t.includes('聚会') || t.includes('派对') || t.includes('家庭') || t.includes('毛线') || t.includes('卡牌'))) rawType = '毛线';

    const category = normalizeCategory(rawType, zhName);
    const lockHours = parseLockHours(durationText, category);

    // Save into local index for future instant hits
    const idx = loadGstoneIndex();
    idx[zhName] = String(gstoneId);
    if (enName) idx[enName.toLowerCase()] = String(gstoneId);
    saveGstoneIndex(idx);

    return {
      gstoneId: String(gstoneId),
      name: enName && !zhName.includes(enName) ? `${zhName}（${enName}）` : zhName,
      zhName,
      enName,
      category,
      subCategory: rawType,
      gstoneTags,
      minPlayers,
      maxPlayers,
      durationText,
      lockHours,
      remoteCover,
      source: '集石 Gstone'
    };
  } catch {
    return null;
  }
}

export async function discoverGstoneIds(query) {
  const cleanQ = query.split(/[（(/]/)[0].trim();
  if (!cleanQ) return [];
  const qLow = cleanQ.toLowerCase();

  const candidateScores = new Map();
  const addCandidate = (id, title, bonus = 0) => {
    const sid = String(id);
    const tLow = String(title || '').toLowerCase();
    let score = bonus;
    if (tLow === qLow || tLow.startsWith(qLow + ' ') || tLow.startsWith(qLow + '（')) score += 120;
    else if (tLow.includes(qLow)) score += 75;
    else if (qLow.length >= 2 && tLow.length >= 2 && qLow.includes(tLow)) score += 55;
    const prev = candidateScores.get(sid) || 0;
    if (score > prev) candidateScores.set(sid, score);
  };

  // 1. Check local pre-built Gstone index
  const idx = loadGstoneIndex();
  for (const [k, id] of Object.entries(idx)) {
    const kLow = k.toLowerCase();
    if (kLow === qLow) addCandidate(id, k, 150);
    else if (kLow.includes(qLow) || (qLow.length >= 2 && qLow.includes(kLow))) addCandidate(id, k, 60);
  }

  // 2. Search Gstone public /article/ and /bbs/
  const searchVariants = [cleanQ];
  const strippedNum = cleanQ.replace(/[0-9]+$/, '').trim();
  if (strippedNum && strippedNum !== cleanQ && strippedNum.length >= 2) {
    searchVariants.push(strippedNum);
  }

  for (const sq of searchVariants) {
    try {
      const [artHtml, bbsHtml] = await Promise.all([
        fetch('https://www.gstonegames.com/article/?keyword=' + encodeURIComponent(sq), {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5000)
        }).then(r => r.text()).catch(() => ''),
        fetch('https://www.gstonegames.com/bbs/?keyword=' + encodeURIComponent(sq), {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5000)
        }).then(r => r.text()).catch(() => '')
      ]);

      for (const m of artHtml.matchAll(/href=["'](?:https?:\/\/www\.gstonegames\.com)?\/game\/info-(\d+)\.html["'][^>]*>([\s\S]*?)<\/a>/gi)) {
        const txt = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (txt && (txt.toLowerCase().includes(sq.toLowerCase()) || sq.toLowerCase().includes(txt.toLowerCase()))) {
          addCandidate(m[1], txt, 80);
        }
      }

      const detailUrls = [
        ...[...artHtml.matchAll(/href=["'](\/article\/detail-\d+\.html)["']/g)].map(m => m[1]).slice(0, 3),
        ...[...bbsHtml.matchAll(/href=["'](\/bbs\/detail-\d+\.html)["']/g)].map(m => m[1]).slice(0, 2)
      ];

      const detailPages = await Promise.all(
        [...new Set(detailUrls)].slice(0, 4).map(u =>
          fetch('https://www.gstonegames.com' + u, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(5000)
          }).then(r => r.text()).catch(() => '')
        )
      );

      for (const ph of detailPages) {
        for (const m of ph.matchAll(/href=["'](?:https?:\/\/www\.gstonegames\.com)?\/game\/info-(\d+)\.html["'][^>]*>([\s\S]*?)<\/a>/gi)) {
          const id = m[1];
          const txt = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (!txt || txt === '主页') continue;
          if (HOT_SIDEBAR_IDS.has(id) && !txt.toLowerCase().includes(sq.toLowerCase())) continue;
          addCandidate(id, txt, 20);
        }
      }
    } catch {}
    if ([...candidateScores.values()].some(sc => sc >= 75)) break;
  }

  return Array.from(candidateScores.entries())
    .filter(([, sc]) => sc >= 40)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id)
    .slice(0, 4);
}

export async function lookupBoardGameSmart(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  const gstoneIds = await discoverGstoneIds(q);
  const gstoneItems = (await Promise.all(gstoneIds.map(id => fetchGstoneGameById(id)))).filter(Boolean);

  if (gstoneItems.length > 0) {
    return gstoneItems;
  }

  // Fallback: Gstone /index/keyword + online cover & title player-count extraction
  const covers = await searchCoversOnline(q, 5);
  let inferredMin = 2;
  let inferredMax = 6;
  let inferredCat = '德美毛';

  for (const c of covers) {
    const rangeMatch = c.title.match(/(\d+)\s*[-~至到]\s*(\d+)\s*人/);
    if (rangeMatch) {
      inferredMin = Math.max(2, Number(rangeMatch[1]));
      inferredMax = Math.max(inferredMin, Number(rangeMatch[2]));
      break;
    }
  }
  const allTitles = covers.map(c => c.title).join(' ');
  if (allTitles.includes('身份') || allTitles.includes('阵营') || allTitles.includes('狼人')) inferredCat = '身份类';
  else if (allTitles.includes('聚会') || allTitles.includes('派对') || allTitles.includes('休闲')) inferredCat = '德美毛';

  return covers.slice(0, 3).map((c, i) => ({
    gstoneId: `fallback_${i}`,
    name: q,
    zhName: q,
    enName: '',
    category: inferredCat,
    subCategory: inferredCat === '德美毛' ? '毛线' : inferredCat,
    gstoneTags: [],
    minPlayers: inferredMin,
    maxPlayers: inferredMax,
    durationText: '20-45分钟',
    lockHours: 1,
    remoteCover: c.remoteUrl,
    source: '图库智能识别'
  }));
}

export async function cacheGstoneCover(remoteUrl, gameKeyOrName) {
  if (!remoteUrl) return null;
  try {
    const res = await fetch(remoteUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://www.gstonegames.com/'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return await cacheRemoteImage(remoteUrl, gameKeyOrName);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1800) return null;
    return await cacheRemoteImage(remoteUrl, gameKeyOrName);
  } catch {
    return null;
  }
}
