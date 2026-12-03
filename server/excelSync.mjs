import XLSX from 'xlsx';
import { resolveLocalCover, getDefaultCoverByCategory } from './coverSearch.mjs';

export function normalizeCategory(rawCat = '', gameName = '') {
  const s = `${rawCat} ${gameName}`;
  if (rawCat.includes('麻将')) return '麻将';
  if (rawCat.includes('扑克') || gameName.includes('掼蛋') || gameName.includes('斗地主')) return '扑克';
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
