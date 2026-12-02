import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub/public/covers');
const manifestPath = path.join(outDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const initRes = await fetch('https://www.baidu.com/', {
  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' }
});
const cookies = initRes.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

const extras = [
  { key: 'cat_doudizhu', name: '斗地主', q: '欢乐斗地主 扑克牌 桌面卡牌' },
  { key: 'cat_texas', name: '德州扑克', q: '德州扑克 筹码 扑克牌 桌垫' },
  { key: 'cat_gouji', name: '够级', q: '山东够级 扑克牌 桌游' }
];

for (const t of extras) {
  const url = 'https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word=' + encodeURIComponent(t.q) + '&pn=0&rn=6';
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36', 'Accept-Language': 'zh-CN,zh;q=0.9', 'Cookie': cookies }
  });
  const txt = await r.text();
  const blocks = txt.split('"thumbURL":"').slice(1);
  for (const b of blocks) {
    const u = b.split('"')[0].replace(/\\/g, '');
    if (!u.startsWith('http')) continue;
    const imgRes = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://image.baidu.com/' } });
    if (!imgRes.ok) continue;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 2500) continue;
    fs.writeFileSync(path.join(outDir, `${t.key}.jpg`), buf);
    manifest[t.name] = `/covers/${t.key}.jpg`;
    manifest[t.key] = `/covers/${t.key}.jpg`;
    console.log(`Saved ${t.name} (${(buf.length/1024).toFixed(1)}KB)`);
    break;
  }
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
