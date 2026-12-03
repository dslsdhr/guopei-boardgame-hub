import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import {
  loadGstoneIndex,
  saveGstoneIndex,
  discoverGstoneIds,
  fetchGstoneGameById
} from '../server/gstoneService.mjs';
import {
  COVERS_DIR,
  loadManifest,
  saveManifest,
  searchCoversOnline
} from '../server/coverSearch.mjs';

// 1. Seed Gstone index from public ranking & hot pages
const idx = loadGstoneIndex();
// Add known exact IDs we already verified
Object.assign(idx, {
  '银河漫游': '38940',
  'Galactic Cruise': '38940',
  '大图书馆': '45745',
  'The Great Library': '45745',
  '勃艮第城堡': '32658',
  '方舟动物园': '29568',
  '璀璨宝石': '563',
  '光辉璀璨': '563',
  '自然和弦': '41898',
  '同谐幽境': '41898',
  '马戏星探': '25396',
  'SCOUT': '25396',
  '瞎掰王': '40849',
  '拉密': '953',
  '阿纳克遗迹': '22677',
  '森森不息': '39006',
  '卡坦岛': '545',
  '冷战热斗': '679',
  '沙丘：帝国': '24495',
  '工业革命：伯明翰': '4320',
  '现代艺术': '760',
  '血染钟楼': '13275',
  '染·钟楼谜团': '13275'
});

for (let p = 1; p <= 5; p++) {
  try {
    const r = await fetch(`https://www.gstonegames.com/ranking/?page=${p}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000)
    });
    const h = await r.text();
    for (const m of h.matchAll(/href=["']\/game\/info-(\d+)\.html["'][^>]*>([^<]+)<\/a>/g)) {
      const id = m[1];
      const name = m[2].trim();
      if (name && !/^\d+(\.\d+)?$/.test(name) && name !== '主页') {
        idx[name] = id;
      }
    }
  } catch {}
}
saveGstoneIndex(idx);
console.log('Seeded Gstone index entries:', Object.keys(idx).length);

// 2. Read all 55 games from formatted seed.xlsx
const wb = XLSX.readFile('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub/data/seed.xlsx');
const rows = XLSX.utils.sheet_to_json(wb.Sheets['社内物资表'], { header: 1, defval: '' }).slice(3);
const games = rows.filter(r => r[1]).map(r => ({ seq: r[0], name: String(r[1]).trim(), type: String(r[2]).trim() }));

const manifest = loadManifest();
let gstoneCount = 0;
let fallbackCount = 0;

for (const g of games) {
  let savedUrl = '';
  const gIds = await discoverGstoneIds(g.name);
  for (const gid of gIds) {
    const info = await fetchGstoneGameById(gid);
    if (info && info.remoteCover) {
      try {
        const res = await fetch(info.remoteCover, {
          headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.gstonegames.com/' },
          signal: AbortSignal.timeout(8000)
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 2000) {
            const fname = `gstone_${gid}.jpg`;
            fs.writeFileSync(path.join(COVERS_DIR, fname), buf);
            savedUrl = `/covers/${fname}`;
            gstoneCount++;
            console.log(`GSTONE [${g.seq}] ${g.name} => info-${gid} (${(buf.length/1024).toFixed(1)}KB)`);
            break;
          }
        }
      } catch {}
    }
  }

  if (!savedUrl) {
    // Fallback: existing manifest or fresh exact search
    const searchKey = g.name.includes('UPUP') ? 'dnup asmodee 桌游卡牌' : g.name;
    const cands = await searchCoversOnline(searchKey, 5);
    for (const c of cands) {
      try {
        const res = await fetch(c.remoteUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://image.baidu.com/' },
          signal: AbortSignal.timeout(7000)
        });
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 2200) continue;
        const fname = `club_${g.seq}.jpg`;
        fs.writeFileSync(path.join(COVERS_DIR, fname), buf);
        savedUrl = `/covers/${fname}`;
        fallbackCount++;
        console.log(`SEARCH [${g.seq}] ${g.name} => ${fname} (${(buf.length/1024).toFixed(1)}KB)`);
        break;
      } catch {}
    }
  }

  if (savedUrl) {
    manifest[g.name] = savedUrl;
    manifest[`seq_${g.seq}`] = savedUrl;
  }
}

saveManifest(manifest);
console.log(`Finished! Gstone official covers: ${gstoneCount}, Search covers: ${fallbackCount}, Total games: ${games.length}`);
