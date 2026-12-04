import XLSX from 'xlsx';
import { resolveLocalCover, getDefaultCoverByCategory } from './coverSearch.mjs';

export function normalizeCategory(rawCat = '', gameName = '') {
  const s = `${rawCat} ${gameName}`;
  if (rawCat.includes('麻将')) return '麻将';
  if (rawCat.includes('扑克') || gameName.includes('扑克') || gameName.includes('掼蛋') || gameName.includes('斗地主')) return '扑克';
  if (rawCat.includes('跑团') || gameName.includes('骰子')) return '跑团';
  if (rawCat.includes('剧本')) return '剧本杀';
  if (gameName.includes('血染钟楼')) return '血染钟楼';
  if (gameName.includes('狼人杀')) return '狼人杀';
  if (rawCat.includes('身份')) return '身份类';
  if (rawCat.includes('德') || rawCat.includes('美') || rawCat.includes('毛')) return '德美毛';
  if (s.includes('麻将')) return '麻将';
  return '德美毛';
}

export function parsePlayerRange(text = '', category = '') {
  if (category === '麻将') return { min: 4, max: 4 };
  const nums = [...String(text).matchAll(/\d+/g)].map(m => parseInt(m[0], 10)).filter(n => n > 0);
  if (nums.length === 0) {
    return { min: 2, max: 6 };
  }
  if (nums.length === 1) {
    const v = Math.max(2, nums[0]);
    return { min: v, max: v };
  }
  const min = Math.max(2, Math.min(...nums)); // User requirement: ignore 1-player mode, start from 2
  const max = Math.max(min, Math.max(...nums));
  return { min, max };
}

export function parseLockHours(durationText = '', category = '') {
  if (!durationText) {
    if (category === '跑团' || category === '剧本杀') return 3;
    if (category === '麻将') return 2;
    return 2;
  }
  const str = String(durationText);
  const nums = [...str.matchAll(/\d+(?:\.\d+)?/g)].map(m => parseFloat(m[0]));
  if (nums.length === 0) return 2;
  const maxVal = Math.max(...nums);
  if (str.includes('小时') || str.toLowerCase().includes('h')) {
    return Math.max(1, Math.ceil(maxVal));
  }
  // Minutes -> round upper bound UP to whole hours
  return Math.max(1, Math.ceil(maxVal / 60));
}

export function parseStockFromName(name = '', notes = '') {
  const combined = `${name} ${notes}`;
  const m = combined.match(/(\d+)\s*[副套盒个]/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 50) return n;
  }
  return 1;
}

export function parseExcelBuffer(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const members = [];
  const games = [];

  // 1. Parse Roster Sheet
  const rosterSheetName = wb.SheetNames.find(n => n.includes('花名册') || n.includes('成员')) || wb.SheetNames[0];
  if (rosterSheetName) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[rosterSheetName], { header: 1, defval: '' });
    let headerIdx = -1;
    let colMap = {};
    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const row = rows[i].map(c => String(c || '').trim());
      const nameIdx = row.findIndex(c => c.includes('姓名'));
      const classIdx = row.findIndex(c => c.includes('班级'));
      if (nameIdx !== -1 && classIdx !== -1) {
        headerIdx = i;
        colMap = {
          name: nameIdx,
          className: classIdx,
          role: row.findIndex(c => c.includes('成员类型') || c.includes('职务') || c.includes('身份')),
          pref: row.findIndex(c => c.includes('第一志愿') || c.includes('意向')),
          notes: row.findIndex(c => c.includes('备注') || c.includes('偏好'))
        };
        break;
      }
    }

    if (headerIdx !== -1) {
      for (let i = headerIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const name = String(r[colMap.name] || '').trim();
        const className = String(r[colMap.className] || '').trim();
        if (!name || !className || name.includes('总人数') || name.includes('姓名')) continue;
        members.push({
          name,
          class_name: className,
          role: colMap.role !== -1 ? String(r[colMap.role] || '普通成员').trim() || '普通成员' : '普通成员',
          preferred_category: colMap.pref !== -1 ? String(r[colMap.pref] || '').trim() : '',
          notes: colMap.notes !== -1 ? String(r[colMap.notes] || '').trim() : ''
        });
      }
    }
  }

  // 2. Parse Inventory Sheet
  const invSheetName = wb.SheetNames.find(n => n.includes('物资') || n.includes('库存') || n.includes('桌游')) || wb.SheetNames[1];
  if (invSheetName && wb.Sheets[invSheetName]) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[invSheetName], { header: 1, defval: '' });
    let headerIdx = -1;
    let colMap = {};
    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const row = rows[i].map(c => String(c || '').trim());
      const nameIdx = row.findIndex(c => c.includes('物资名称') || c.includes('桌游名称') || c === '桌游' || c.includes('桌游 /'));
      if (nameIdx !== -1) {
        headerIdx = i;
        colMap = {
          seq: row.findIndex(c => c.includes('序号')),
          name: nameIdx,
          type: row.findIndex(c => c.includes('类型')),
          players: row.findIndex(c => c.includes('人数')),
          duration: row.findIndex(c => c.includes('时间') || c.includes('时长')),
          tagline: row.findIndex(c => c.includes('推荐语') || c.includes('安利')),
          source: row.findIndex(c => c === '来源' || c.includes('来源')),
          holder: row.findIndex(c => c.includes('持有人')),
          status: row.findIndex(c => c.includes('状态')),
          notes: row.findIndex(c => c.includes('备注') || c.includes('版本'))
        };
        break;
      }
    }

    if (headerIdx !== -1) {
      for (let i = headerIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const name = String(r[colMap.name] || '').trim();
        if (!name || name.includes('物资总计')) continue;
        const seqVal = colMap.seq !== -1 ? parseInt(r[colMap.seq], 10) : i - headerIdx;
        const rawType = colMap.type !== -1 ? String(r[colMap.type] || '').trim() : '德式';
        const category = normalizeCategory(rawType, name);
        const durationText = colMap.duration !== -1 ? String(r[colMap.duration] || '').trim() : '';
        const playersText = colMap.players !== -1 ? String(r[colMap.players] || '').trim() : '';
        const { min, max } = parsePlayerRange(playersText, category);
        const lockHours = parseLockHours(durationText, category);
        const tagline = colMap.tagline !== -1 ? String(r[colMap.tagline] || '').trim() : '';
        const status = colMap.status !== -1 ? String(r[colMap.status] || '').trim() : '';
        const notes = colMap.notes !== -1 ? String(r[colMap.notes] || '').trim() : '';
        const isAvailable = status.includes('已入库') || status.includes('可用') || status.includes('在库') ? 1 : 0;
        const stockCount = parseStockFromName(name, notes);
        const localCover = resolveLocalCover(name, category)
          || (seqVal ? resolveLocalCover(`seq_${seqVal}`) : null)
          || getDefaultCoverByCategory(category);

        games.push({
          seq: Number.isFinite(seqVal) ? seqVal : null,
          name,
          category,
          sub_category: rawType || category,
          min_players: min,
          max_players: max,
          duration_text: durationText || `${lockHours}小时内`,
          lock_hours: lockHours,
          tagline,
          source_type: colMap.source !== -1 ? String(r[colMap.source] || '').trim() : '',
          holder: colMap.holder !== -1 ? String(r[colMap.holder] || '').trim() : '',
          status: status || '待确认',
          is_available: isAvailable,
          stock_count: stockCount,
          cover_url: localCover,
          notes
        });
      }
    }
  }

  return { members, games };
}

export function exportExcelBuffer({ members = [], games = [], mode = 'submit' }) {
  const collator = new Intl.Collator('zh-CN', { numeric: true });
  const roleRank = role => {
    if (role === '社长') return 1;
    if (role === '副社长') return 2;
    if (role && role !== '普通成员' && role !== '游客') return 3;
    if (role === '游客') return 5;
    return 4;
  };

  const sortedMembers = [...members].sort((a, b) => {
    const ra = roleRank(a.role);
    const rb = roleRank(b.role);
    if (ra !== rb) return ra - rb;
    if (ra < 4) return (a.id || 0) - (b.id || 0);
    const cCmp = collator.compare(a.class_name || '', b.class_name || '');
    if (cCmp !== 0) return cCmp;
    return collator.compare(a.name || '', b.name || '');
  });

  const totalCount = sortedMembers.length;
  const coreCount = sortedMembers.filter(m => m.role && m.role !== '普通成员' && m.role !== '游客').length;
  const guestCount = sortedMembers.filter(m => m.role === '游客').length;
  const regularCount = totalCount - coreCount - guestCount;
  const classCount = new Set(sortedMembers.map(m => m.class_name).filter(Boolean)).size;

  const wb = XLSX.utils.book_new();

  if (mode === 'submit') {
    const guestNote = guestCount > 0 ? `，游客 ${guestCount} 人` : '';
    const aoa = [
      ['国培桌游社成员花名册', '', '', '', ''],
      [`成员总数：${totalCount} 人（社团骨干 ${coreCount} 人，普通成员 ${regularCount} 人${guestNote}，覆盖 ${classCount} 个班级）`, '', '', '', ''],
      ['序号', '姓名', '班级', '社团职务', '备注']
    ];
    sortedMembers.forEach((m, i) => {
      const role = m.role || '普通成员';
      aoa.push([
        i + 1,
        m.name,
        m.class_name,
        role,
        role !== '普通成员' ? role : ''
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } }
    ];
    ws['!cols'] = [
      { wch: 8 },
      { wch: 16 },
      { wch: 24 },
      { wch: 14 },
      { wch: 22 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, '桌游社成员花名册');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }

  // Full mode: 2 sheets (成员花名册 + 社内物资表), round-trip compatible with parseExcelBuffer
  const rosterAoa = [
    ['桌游社成员信息表（招新花名册）', '', '', '', ''],
    [`总人数：${totalCount}（核心 ${coreCount} / 普通 ${totalCount - coreCount}）`, '', '', '', ''],
    ['姓名 / 昵称 *', '班级', '成员类型', '第一志愿', '备注 / 细项偏好']
  ];
  sortedMembers.forEach(m => {
    rosterAoa.push([
      m.name,
      m.class_name,
      m.role || '普通成员',
      m.preferred_category || '',
      m.notes || ''
    ]);
  });
  const ws1 = XLSX.utils.aoa_to_sheet(rosterAoa);
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } }
  ];
  ws1['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 28 }
  ];
  XLSX.utils.book_append_sheet(wb, ws1, '成员花名册');

  const inStockCnt = games.filter(g => g.is_available).length;
  const invAoa = [
    ['桌游社社内物资与桌游清单', '', '', '', '', '', '', '', '', ''],
    [`物资总计：${games.length} 项 ｜ 已入库可借：${inStockCnt} 款 ｜ 未入库/待采购：${games.length - inStockCnt} 款`, '', '', '', '', '', '', '', '', ''],
    ['序号', '物资名称', '桌游类型', '支持人数', '游玩时间', '推荐语（网页开桌吸引报名展示）', '来源', '持有人', '状态', '备注说明']
  ];
  games.forEach((g, idx) => {
    const pText = g.min_players === g.max_players ? `${g.min_players}人` : `${g.min_players}-${g.max_players}人`;
    invAoa.push([
      idx + 1,
      g.name,
      g.sub_category || g.category,
      pText,
      g.duration_text || '',
      g.tagline || '',
      g.source_type || '',
      g.holder || '',
      g.status || (g.is_available ? '已入库' : '待采购'),
      g.notes || ''
    ]);
  });
  const ws2 = XLSX.utils.aoa_to_sheet(invAoa);
  ws2['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } }
  ];
  ws2['!cols'] = [
    { wch: 7 },
    { wch: 30 },
    { wch: 11 },
    { wch: 11 },
    { wch: 14 },
    { wch: 44 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 32 }
  ];
  XLSX.utils.book_append_sheet(wb, ws2, '社内物资表');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
