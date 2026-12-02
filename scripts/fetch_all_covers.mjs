import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub/public/covers');
fs.mkdirSync(outDir, { recursive: true });

const initRes = await fetch('https://www.baidu.com/', {
  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' }
});
const cookies = initRes.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

async function searchImageCandidates(query) {
  const results = [];
  try {
    const url = 'https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word=' + encodeURIComponent(query) + '&pn=0&rn=8';
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Cookie': cookies
      }
    });
    const txt = await r.text();
    try {
      const j = JSON.parse(txt);
      for (const item of (j.data || [])) {
        if (item && item.thumbURL) {
          results.push({
            title: (item.fromPageTitleEnc || item.fromPageTitle || '').replace(/<[^>]+>/g, ''),
            url: item.thumbURL
          });
        }
      }
    } catch {
      // Regex fallback for malformed JSON strings
      const blocks = txt.split('"thumbURL":"').slice(1);
      for (const b of blocks) {
        const u = b.split('"')[0].replace(/\\/g, '');
        const tMatch = b.match(/"fromPageTitleEnc":"([^"]*)"/);
        if (u.startsWith('http')) {
          results.push({ title: tMatch ? tMatch[1] : '', url: u });
        }
      }
    }
  } catch (e) {
    console.error('Baidu search error:', query, e.message);
  }

  if (results.length === 0) {
    try {
      const soUrl = 'https://image.so.com/j?q=' + encodeURIComponent(query) + '&src=srp&sn=0&pn=5';
      const soRes = await fetch(soUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' }
      });
      const soJson = await soRes.json();
      for (const item of (soJson.list || [])) {
        if (item && item.thumb) {
          results.push({ title: (item.title || '').replace(/<[^>]+>/g, ''), url: item.thumb });
        }
      }
    } catch {}
  }
  return results;
}

const targets = [
  { key: 'item_1', name: '银河漫游（Galactic Cruise）', q: '银河漫游 Galactic Cruise 桌游' },
  { key: 'item_2', name: '大图书馆（The Great Library）', q: '大图书馆 The Great Library 桌游' },
  { key: 'item_3', name: '拉密 / 以色列麻将（Rummikub）', q: '拉密 Rummikub 以色列麻将 桌游盒' },
  { key: 'item_4', name: 'NANA777（Trio / 娜娜）', q: 'NANA Trio 娜娜 桌游卡牌' },
  { key: 'item_5', name: '翻转7（Flip 7）', q: '翻转7 桌游卡牌' },
  { key: 'item_6', name: '魔法运动员 / 胡闹运动会（Magical Athlete）', q: '魔法运动员 Magical Athlete 桌游' },
  { key: 'item_7', name: '便携麻将机 + 立直麻将 + 国标麻将牌', q: '立直麻将牌 日麻 桌游' },
  { key: 'item_8', name: '方舟动物园（Ark Nova 大全套）', q: '方舟动物园 Ark Nova 桌游中文版' },
  { key: 'item_9', name: '勃艮第城堡（典藏版）', q: '勃艮第城堡 典藏版 桌游' },
  { key: 'item_10', name: '光辉璀璨 / 璀璨宝石（精灵梦幻版）', q: '璀璨宝石 Splendor 桌游中文版' },
  { key: 'item_11', name: '同谐幽境 / 自然和弦（Harmonies）', q: '自然和弦 Harmonies 正版桌游' },
  { key: 'item_12', name: '时序谜局（Take Time）', q: '时序谜局 Take Time 桌游' },
  { key: 'item_13', name: '幽灵笔记（Phantom Ink）', q: '幽灵笔记 Phantom Ink 桌游' },
  { key: 'item_14', name: '出包魔导师（Abraca...What?）', q: '出包魔导师 桌游盒' },
  { key: 'item_15', name: '阿瓦隆（Avalon）', q: '阿瓦隆 Avalon 桌游卡牌正版' },
  { key: 'item_16', name: '狼人杀（E4暗金尊享版）', q: '狼人杀 官方正版 桌游铁盒卡牌' },
  { key: 'item_17', name: '忍者之夜（Night of the Ninja）', q: '忍者之夜 Night of the Ninja 桌游' },
  { key: 'item_18', name: '血与刃的白蔷薇 2.0', q: '血与刃的白蔷薇 桌游卡牌' },
  { key: 'item_19', name: '三国杀（王者之战2026校园行版）', q: '三国杀 正版标准版 桌游卡牌盒' },
  { key: 'item_20', name: '风声：黑名单', q: '风声黑名单 正版桌游卡牌' },
  { key: 'item_21', name: '工业革命：匹兹堡（Brass: Pittsburgh）', q: '工业革命 Brass 桌游盒' },
  { key: 'item_22', name: 'SETI：地外文明（含太空机构扩展）', q: 'SETI 地外文明 桌游中文版' },
  { key: 'item_23', name: '工业革命：伯明翰（Brass: Birmingham）', q: '工业革命 伯明翰 Brass Birmingham 桌游' },
  { key: 'item_24', name: '现代艺术', q: '现代艺术 Modern Art 桌游中文版' },
  { key: 'item_25', name: '富饶之城', q: '富饶之城 Citadels 桌游中文版' },
  { key: 'item_26', name: '巫师飞塔', q: '巫师飞塔 Wandering Towers 桌游' },
  { key: 'item_27', name: '森森不息', q: '森森不息 Forest Shuffle 桌游' },
  { key: 'item_28', name: '情书', q: '情书 Love Letter 桌游卡牌盒' },
  { key: 'item_29', name: '展翅翱翔（轻羽版）', q: '展翅翱翔 Wingspan 桌游中文版' },
  { key: 'item_30', name: '阿纳克遗迹', q: '阿纳克遗迹 桌游中文版' },
  { key: 'item_31', name: 'Scout', q: 'SCOUT Oink 桌游卡牌盒' },
  { key: 'item_32', name: '京城寻宝', q: '京城寻宝 桌游卡牌' },
  { key: 'item_33', name: '动物礼仪师', q: '动物礼仪师 桌游卡牌' },
  { key: 'item_34', name: '机密暗号/行动代号', q: '行动代号 Codenames 桌游中文版' },
  { key: 'item_35', name: '截码战/谍报风云', q: '截码战 Decrypto 桌游中文版' },
  { key: 'item_36', name: '骰子', q: '跑团 多面体骰子 D20 桌游' },
  { key: 'item_37', name: '旋风竞速', q: '旋风竞速 Heat 赛车桌游' },
  { key: 'item_38', name: '方格游戏 / 角斗士棋（Blokus）', q: '角斗士棋 Blokus 方格游戏 桌游' },
  { key: 'item_39', name: '拉斯维加斯（Las Vegas）', q: '拉斯维加斯 Las Vegas 桌游中文版' },
  { key: 'item_40', name: '马尼拉（Manila）', q: '马尼拉 Manila 桌游中文版' },
  { key: 'item_41', name: '掼蛋扑克（6副）', q: '掼蛋专用扑克牌 比赛桌游' },
  { key: 'cat_botc', name: '血染钟楼', q: '血染钟楼 桌游 染钟楼谜团' },
  { key: 'cat_trpg', name: '跑团', q: '克苏鲁的呼唤 跑团 规则书 骰子' },
  { key: 'cat_larp', name: '剧本杀', q: '盒装剧本杀 推理桌游礼盒' },
  { key: 'cat_riichi', name: '立直麻将', q: '日本立直麻将牌 点棒 桌垫' },
  { key: 'cat_guobiao', name: '国标麻将', q: '国标麻将牌 比赛专用' },
  { key: 'cat_sichuan', name: '四川麻将', q: '四川麻将 血战到底 麻将牌' },
  { key: 'cat_euro', name: '德美毛', q: '卡坦岛 卡卡颂 德式策略桌游' },
  { key: 'cat_party', name: '毛线', q: '聚会派对桌游 卡牌合集' },
  { key: 'cat_social', name: '身份类', q: '狼人杀 阿瓦隆 阵营推理桌游' },
  { key: 'cat_poker', name: '扑克', q: '扑克牌 掼蛋 桌面游戏' }
];

const manifest = {};
let okCount = 0;

for (const t of targets) {
  const filePath = path.join(outDir, `${t.key}.jpg`);
  const candidates = await searchImageCandidates(t.q);
  let saved = false;
  for (const c of candidates) {
    try {
      const imgRes = await fetch(c.url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://image.baidu.com/'
        }
      });
      if (!imgRes.ok) continue;
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length < 2500) continue; // skip tiny broken placeholders
      fs.writeFileSync(filePath, buf);
      manifest[t.name] = `/covers/${t.key}.jpg`;
      manifest[t.key] = `/covers/${t.key}.jpg`;
      console.log(`OK [${t.key}] ${t.name} (${(buf.length / 1024).toFixed(1)}KB) <- ${c.title.slice(0, 38)}`);
      saved = true;
      okCount++;
      break;
    } catch {}
  }
  if (!saved) {
    console.log(`MISS [${t.key}] ${t.name}`);
  }
  await new Promise(r => setTimeout(r, 150));
}

fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`Done! Saved ${okCount}/${targets.length} covers.`);
