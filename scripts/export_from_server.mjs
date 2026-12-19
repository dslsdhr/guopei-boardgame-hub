import fs from 'node:fs';
import ExcelJS from 'exceljs';

const SERVER_URL = process.env.SERVER_URL || 'http://60.205.226.128:8088/api/bootstrap';
const MASTER_XLSX = 'c:/Users/12584/Desktop/国培/桌游社/桌游社成员花名册与物资表.xlsx';
const SUBMIT_XLSX = 'c:/Users/12584/Desktop/国培/桌游社/国培桌游社成员花名册（上交版）.xlsx';
const SEED_XLSX = 'c:/Users/12584/Desktop/国培/桌游社/boardgame-hub/data/seed.xlsx';

const res = await fetch(SERVER_URL);
if (!res.ok) throw new Error(`Failed to fetch ${SERVER_URL}: ${res.status}`);
const live = await res.json();

console.log(`[1] Pulled from live server: ${live.members.length} members, ${live.games.length} games`);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(MASTER_XLSX);
const ws1 = wb.getWorksheet('成员花名册');

// Read existing rich metadata (wechat, survey marks E..M, free time O, notes P) keyed by class|name
const existingMeta = new Map();
for (let r = 5; r <= ws1.rowCount; r++) {
  const row = ws1.getRow(r);
  const name = String(row.getCell(1).value || '').trim();
  const cls = String(row.getCell(2).value || '').trim();
  if (!name) continue;
  const key = `${cls}|${name}`;
  const cur = existingMeta.get(key) || {
    origOrder: r,
    role: '',
    wechat: '',
    marks: {}, // col 5..13
    freeTime: '',
    notes: ''
  };
  const roleVal = String(row.getCell(3).value || '').trim();
  if (roleVal && (cur.role === '' || cur.role === '普通成员')) cur.role = roleVal;
  const wc = String(row.getCell(4).value || '').trim();
  if (wc && !cur.wechat) cur.wechat = wc;
  for (let c = 5; c <= 13; c++) {
    const v = String(row.getCell(c).value || '').trim();
    if (v && !cur.marks[c]) cur.marks[c] = v;
  }
  const ft = String(row.getCell(15).value || '').trim();
  if (ft && !cur.freeTime) cur.freeTime = ft;
  const nt = String(row.getCell(16).value || '').trim();
  if (nt && !cur.notes) cur.notes = nt;
  existingMeta.set(key, cur);
}

const roleRank = role => {
  if (role === '社长') return 1;
  if (role === '副社长') return 2;
  if (role && role !== '普通成员') return 3;
  return 4;
};

// Merge live.members with existingMeta; prefer non-ordinary role if either has it
const mergedMembers = live.members.map(m => {
  const key = `${m.class_name}|${m.name}`;
  const meta = existingMeta.get(key);
  let finalRole = m.role || '普通成员';
  if (meta?.role && meta.role !== '普通成员' && finalRole === '普通成员') {
    finalRole = meta.role;
  }
  return {
    id: m.id,
    name: m.name,
    class_name: m.class_name,
    role: finalRole,
    preferred_category: m.preferred_category || '',
    wechat: meta?.wechat || '',
    marks: meta?.marks || {},
    freeTime: meta?.freeTime || '',
    notes: meta?.notes || m.notes || '',
    origOrder: meta?.origOrder ?? (10000 + m.id),
    isNewFromWeb: !meta
  };
});

// Sort: Officers first (社长 -> 副社长 -> 骨干 preserving original order), then 普通成员 sorted by 班级 -> 姓名 (or preserving existing order? Actually sorting 普通成员 by 班级 groups classmates cleanly for submission!)
// Wait: let's keep Core Officers in their exact leadership order at top, and sort 普通成员 by class_name (natural zh-CN numeric sort) then name!
const collator = new Intl.Collator('zh-CN', { numeric: true });
mergedMembers.sort((a, b) => {
  const ra = roleRank(a.role);
  const rb = roleRank(b.role);
  if (ra !== rb) return ra - rb;
  if (ra < 4) return a.origOrder - b.origOrder;
  const cCmp = collator.compare(a.class_name, b.class_name);
  if (cCmp !== 0) return cCmp;
  return collator.compare(a.name, b.name);
});

const coreCount = mergedMembers.filter(m => m.role !== '普通成员').length;
const totalCount = mergedMembers.length;

// Update Row 2 summary in Sheet 1
const summaryStr = `总人数：${totalCount}（核心 ${coreCount} / 普通 ${totalCount - coreCount}）`;
ws1.getRow(2).getCell(1).value = summaryStr;

const thinBorder = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
};

const maxTemplateRow = Math.max(ws1.rowCount, 5 + mergedMembers.length + 20);
// Update Row 2 COUNTIF formulas to cover up to maxTemplateRow
const colLetters = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];
for (let c = 5; c <= 13; c++) {
  const L = colLetters[c];
  ws1.getRow(2).getCell(c).value = {
    formula: `"①"&COUNTIF(${L}5:${L}${maxTemplateRow},"①")&"/总"&(COUNTIF(${L}5:${L}${maxTemplateRow},"①")+COUNTIF(${L}5:${L}${maxTemplateRow},"✓"))`
  };
}

for (let r = 5; r <= maxTemplateRow; r++) {
  const idx = r - 5;
  const row = ws1.getRow(r);
  row.height = 23;
  const m = mergedMembers[idx];
  const isStripe = idx % 2 === 0;
  const baseBg = m && m.role !== '普通成员'
    ? 'FFFFFBEB'
    : (isStripe ? 'FFF8FAFC' : 'FFFFFFFF');

  for (let c = 1; c <= 16; c++) {
    const cell = row.getCell(c);
    cell.border = thinBorder;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
    cell.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FF0F172A' } };
    cell.alignment = {
      horizontal: (c === 3 || (c >= 5 && c <= 14)) ? 'center' : 'left',
      vertical: 'middle',
      wrapText: true
    };
    cell.value = '';
  }

  if (!m) continue;

  row.getCell(1).value = m.name;
  if (m.role !== '普通成员') {
    row.getCell(1).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  }
  row.getCell(2).value = m.class_name;
  row.getCell(3).value = m.role;
  if (m.role === '社长' || m.role === '副社长') {
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    row.getCell(3).font = { name: 'Microsoft YaHei', size: 9, bold: true, color: { argb: 'FF92400E' } };
  } else if (m.role !== '普通成员') {
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
    row.getCell(3).font = { name: 'Microsoft YaHei', size: 9, bold: true, color: { argb: 'FF3730A3' } };
  } else {
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    row.getCell(3).font = { name: 'Microsoft YaHei', size: 9, color: { argb: 'FF334155' } };
  }
  row.getCell(4).value = m.wechat;

  // Map preferred_category if no survey marks existed yet
  const catColMap = { '德美毛': 5, '狼人杀': 6, '血染钟楼': 7, '阿瓦隆': 8, '身份类': 9, '其他身份': 9, '跑团': 10, '剧本杀': 11, '麻将': 12, '扑克': 13 };
  const hasMarks = Object.keys(m.marks).length > 0;
  if (hasMarks) {
    for (const [colStr, markVal] of Object.entries(m.marks)) {
      const cNum = Number(colStr);
      row.getCell(cNum).value = markVal;
      if (markVal === '①') {
        row.getCell(cNum).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF4F46E5' } };
      }
    }
  } else if (m.preferred_category && catColMap[m.preferred_category]) {
    const cNum = catColMap[m.preferred_category];
    row.getCell(cNum).value = '①';
    row.getCell(cNum).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF4F46E5' } };
  }

  row.getCell(14).value = {
    formula: `IFERROR(INDEX($E$4:$M$4,1,MATCH("①",E${r}:M${r},0)),"")`
  };
  row.getCell(15).value = m.freeTime;
  row.getCell(16).value = m.notes;
}

// Also sync Sheet 2 (社内物资表) statuses & append any newly added available games from live server
const ws2 = wb.getWorksheet('社内物资表');
if (ws2) {
  const normKey = s => String(s || '').trim().split(/[（(]/)[0].trim().toLowerCase();
  const parenKey = s => {
    const m = String(s || '').match(/[（(]([^）)]+)[）)]/);
    return m ? m[1].trim().toLowerCase() : '';
  };
  const liveGameMap = new Map(live.games.map(g => [g.name, g]));
  const liveGameBaseMap = new Map(live.games.map(g => [normKey(g.name), g]));
  const seenNames = new Set();
  const seenBases = new Set();
  const seenParens = new Set();
  let lastDataRow = 3;

  for (let r = 4; r <= ws2.rowCount; r++) {
    const row = ws2.getRow(r);
    const gName = String(row.getCell(2).value || '').trim();
    if (!gName || gName.includes('物资总计')) continue;
    lastDataRow = r;
    const base = normKey(gName);
    const pk = parenKey(gName);
    seenNames.add(gName);
    seenBases.add(base);
    if (pk) seenParens.add(pk);
    const lg = liveGameMap.get(gName) || liveGameBaseMap.get(base);
    if (lg) {
      row.getCell(6).value = lg.tagline || row.getCell(6).value;
      row.getCell(8).value = lg.holder || row.getCell(8).value;
      row.getCell(10).value = lg.status;
      if (lg.is_available) {
        row.getCell(10).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
        row.getCell(10).font = { name: 'Microsoft YaHei', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
      }
    }
  }

  // Append any newly added available games from live server not yet present in Sheet 2
  const missingAvailable = live.games.filter(g => {
    if (!g.is_available) return false;
    const pk = parenKey(g.name);
    return !seenNames.has(g.name) && !seenBases.has(normKey(g.name)) && (!pk || !seenParens.has(pk));
  });
  for (const g of missingAvailable) {
    lastDataRow++;
    const row = ws2.getRow(lastDataRow);
    row.height = 28;
    const vals = [
      lastDataRow - 3,
      g.name,
      g.sub_category || g.category,
      `${g.min_players}-${g.max_players}人`,
      g.duration_text || '',
      g.tagline || '',
      g.source_type || '个人持有',
      g.holder || '',
      '',
      g.status || '已入库',
      '',
      g.notes || ''
    ];
    vals.forEach((v, idx) => {
      const cell = row.getCell(idx + 1);
      cell.value = v;
      cell.border = thinBorder;
      cell.font = { name: 'Microsoft YaHei', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal: [0, 2, 3, 4, 6, 7, 8, 9, 10].includes(idx) ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true
      };
    });
    row.getCell(10).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
    row.getCell(10).font = { name: 'Microsoft YaHei', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
  }

  let inStockCnt = 0;
  let unshippedCnt = 0;
  let wishlistCnt = 0;
  for (let r = 4; r <= ws2.rowCount; r++) {
    const row = ws2.getRow(r);
    const gName = String(row.getCell(2).value || '').trim();
    if (!gName || gName.includes('物资总计')) continue;
    const st = String(row.getCell(10).value || '').trim();
    if (st.includes('已入库')) inStockCnt++;
    else if (st.includes('未发货')) unshippedCnt++;
    else wishlistCnt++;
  }
  ws2.getRow(2).getCell(1).value = `物资总计：${inStockCnt + unshippedCnt + wishlistCnt} 项  ｜  已入库可借：${inStockCnt} 款  ｜  在途未发货：${unshippedCnt} 款  ｜  待采购心愿单：${wishlistCnt} 款`;
}

await wb.xlsx.writeFile(MASTER_XLSX);
fs.copyFileSync(MASTER_XLSX, SEED_XLSX);
console.log(`[2] Updated master file & seed.xlsx: ${MASTER_XLSX} (${totalCount} members)`);

// 2. Generate Clean Submission Roster (国培桌游社成员花名册（上交版）.xlsx)
const subWb = new ExcelJS.Workbook();
const subWs = subWb.addWorksheet('桌游社成员花名册', {
  pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  views: [{ state: 'frozen', ySplit: 3 }]
});

subWs.columns = [
  { key: 'seq', width: 8 },
  { key: 'name', width: 16 },
  { key: 'class_name', width: 24 },
  { key: 'role', width: 14 },
  { key: 'notes', width: 24 }
];

// Row 1: Title
subWs.mergeCells('A1:E1');
const tRow = subWs.getRow(1);
tRow.height = 36;
tRow.getCell(1).value = '国培桌游社成员花名册';
tRow.getCell(1).font = { name: 'Microsoft YaHei', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
tRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
tRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

// Row 2: Subtitle stats
subWs.mergeCells('A2:E2');
const sRow = subWs.getRow(2);
sRow.height = 24;
const classSet = new Set(mergedMembers.map(m => m.class_name));
sRow.getCell(1).value = `成员总数：${totalCount} 人（社团骨干 ${coreCount} 人，普通成员 ${totalCount - coreCount} 人，覆盖 ${classSet.size} 个班级）`;
sRow.getCell(1).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF334155' } };
sRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
sRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

// Row 3: Column headers
const hRow = subWs.getRow(3);
hRow.height = 26;
['序号', '姓名', '班级', '社团职务', '备注'].forEach((label, i) => {
  const cell = hRow.getCell(i + 1);
  cell.value = label;
  cell.font = { name: 'Microsoft YaHei', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.border = thinBorder;
});

mergedMembers.forEach((m, idx) => {
  const row = subWs.getRow(4 + idx);
  row.height = 22;
  const isOfficer = m.role !== '普通成员';
  const bg = isOfficer ? 'FFFFFBEB' : (idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC');
  const vals = [
    idx + 1,
    m.name,
    m.class_name,
    m.role,
    isOfficer ? m.role : ''
  ];
  vals.forEach((v, ci) => {
    const cell = row.getCell(ci + 1);
    cell.value = v;
    cell.border = thinBorder;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.font = {
      name: 'Microsoft YaHei',
      size: 10,
      bold: ci === 1 && isOfficer,
      color: { argb: 'FF0F172A' }
    };
    cell.alignment = {
      horizontal: ci === 4 ? 'left' : 'center',
      vertical: 'middle'
    };
  });
});

subWs.autoFilter = { from: 'A3', to: `E${3 + mergedMembers.length}` };
await subWb.xlsx.writeFile(SUBMIT_XLSX);
console.log(`[3] Generated clean submission roster: ${SUBMIT_XLSX} (${totalCount} members across ${classSet.size} classes)`);
