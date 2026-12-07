import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const COVERS_DIR = path.resolve(__dirname, '../public/covers');
fs.mkdirSync(COVERS_DIR, { recursive: true });

let cachedBaiduCookies = '';
let cookieFetchedAt = 0;

async function getBaiduCookies() {
  if (cachedBaiduCookies && Date.now() - cookieFetchedAt < 1000 * 60 * 30) {
    return cachedBaiduCookies;
  }
  try {
    const res = await fetch('https://www.baidu.com/', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(6000)
    });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    cachedBaiduCookies = setCookies.map(c => c.split(';')[0]).join('; ');
    cookieFetchedAt = Date.now();
  } catch {
    cachedBaiduCookies = '';
  }
  return cachedBaiduCookies;
}

export function loadManifest() {
  const manifestPath = path.join(COVERS_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return {};
  }
}

export function saveManifest(manifest) {
  const manifestPath = path.join(COVERS_DIR, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
}

export function getDefaultCoverByCategory(category = '', subRule = '') {
  if (subRule) {
    if (subRule.includes('立直') || subRule.includes('日麻')) return '/covers/cat_riichi.jpg';
    if (subRule.includes('国标')) return '/covers/cat_guobiao.jpg';
    if (subRule.includes('四川') || subRule.includes('血战') || subRule.includes('血流')) return '/covers/cat_sichuan.jpg';
    if (subRule.includes('斗地主')) return '/covers/cat_doudizhu.jpg';
    if (subRule.includes('德州')) return '/covers/cat_texas.jpg';
    if (subRule.includes('够级')) return '/covers/cat_gouji.jpg';
    if (subRule.includes('掼蛋')) return '/covers/item_41.jpg';
  }
  if (category.includes('血染')) return '/covers/cat_botc.jpg';
  if (category.includes('狼人杀')) return '/covers/item_16.jpg';
  if (category.includes('跑团')) return '/covers/cat_trpg.jpg';
  if (category.includes('剧本杀')) return '/covers/cat_larp.jpg';
  if (category.includes('麻将')) return '/covers/cat_riichi.jpg';
  if (category.includes('扑克')) return '/covers/cat_poker.jpg';
  if (category.includes('身份')) return '/covers/cat_social.jpg';
  if (category.includes('毛线')) return '/covers/cat_party.jpg';
  return '/covers/cat_euro.jpg';
}

export function resolveLocalCover(gameName = '', category = '', subRule = '') {
  const manifest = loadManifest();
  const trimmed = gameName.trim();
  if (manifest[trimmed]) return manifest[trimmed];

  // Fuzzy match by prefix / base name before parentheses or slash
  const baseName = trimmed.split(/[（(/]/)[0].trim();
  if (baseName) {
    for (const [k, v] of Object.entries(manifest)) {
      if (k === baseName || (baseName.length >= 2 && k.includes(baseName))) {
        return v;
      }
    }
  }
  return null;
}

export async function searchCoversOnline(rawQuery, limit = 6) {
  const q = `${rawQuery.trim()} 桌游`.trim();
  const results = [];
  const cookies = await getBaiduCookies();

  try {
    const url = 'https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word=' + encodeURIComponent(q) + '&pn=0&rn=10';
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        ...(cookies ? { Cookie: cookies } : {})
      },
      signal: AbortSignal.timeout(7000)
    });
    const txt = await r.text();
    try {
      const j = JSON.parse(txt);
      for (const item of (j.data || [])) {
        if (item && item.thumbURL && item.thumbURL.startsWith('http')) {
          results.push({
            title: (item.fromPageTitleEnc || item.fromPageTitle || rawQuery).replace(/<[^>]+>/g, ''),
            remoteUrl: item.thumbURL
          });
        }
      }
    } catch {
      const blocks = txt.split('"thumbURL":"').slice(1);
      for (const b of blocks) {
        const u = b.split('"')[0].replace(/\\/g, '');
        const tMatch = b.match(/"fromPageTitleEnc":"([^"]*)"/);
        if (u.startsWith('http')) {
          results.push({
            title: (tMatch ? tMatch[1] : rawQuery).replace(/<[^>]+>/g, ''),
            remoteUrl: u
          });
        }
      }
    }
  } catch {}

  if (results.length === 0) {
    try {
      const soUrl = 'https://image.so.com/j?q=' + encodeURIComponent(q) + '&src=srp&sn=0&pn=8';
      const soRes = await fetch(soUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' },
        signal: AbortSignal.timeout(7000)
      });
      const soJson = await soRes.json();
      for (const item of (soJson.list || [])) {
        if (item && item.thumb && item.thumb.startsWith('http')) {
          results.push({
            title: (item.title || rawQuery).replace(/<[^>]+>/g, ''),
            remoteUrl: item.thumb
          });
        }
      }
    } catch {}
  }

  return results.slice(0, limit);
}

export async function cacheRemoteImage(remoteUrl, gameName = '') {
  if (!remoteUrl || remoteUrl.startsWith('/covers/')) return remoteUrl;
  try {
    let targetUrl = remoteUrl;
    if (targetUrl.includes('oss.gstonegames.com')) {
      targetUrl = `${targetUrl.split('?')[0]}?x-oss-process=image/resize,m_pad,h_480,w_480,color_FFFFFF/quality,q_85/format,jpg`;
    }
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'image/jpeg,image/png;q=0.9',
        'Referer': targetUrl.includes('gstonegames.com') ? 'https://www.gstonegames.com/' : 'https://image.baidu.com/'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1800 || buf.length > 5 * 1024 * 1024) return null;
    // Reject WebP bytes since WeChat link-share scraper ignores WebP thumbnails
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf.subarray(8, 12).toString() === 'WEBP') {
      return null;
    }
    const hash = crypto.createHash('md5').update(targetUrl).digest('hex').slice(0, 12);
    const filename = `net_${hash}.jpg`;
    fs.writeFileSync(path.join(COVERS_DIR, filename), buf);
    const localUrl = `/covers/${filename}`;
    if (gameName && gameName.trim()) {
      const manifest = loadManifest();
      manifest[gameName.trim()] = localUrl;
      saveManifest(manifest);
    }
    return localUrl;
  } catch {
    return null;
  }
}

export async function ensureGameCover(gameName, category = '', subRule = '') {
  const existing = resolveLocalCover(gameName, category, subRule);
  if (existing) return existing;

  if (gameName && gameName.trim()) {
    const candidates = await searchCoversOnline(gameName.trim(), 4);
    for (const c of candidates) {
      const cached = await cacheRemoteImage(c.remoteUrl, gameName.trim());
      if (cached) return cached;
    }
  }
  return getDefaultCoverByCategory(category, subRule);
}
