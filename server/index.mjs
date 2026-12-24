import http from 'node:http';
import { handlePokerRequest } from './poker/routes.mjs';
import { handleQuizRequest } from './quiz/routes.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  db,
  initDatabase,
  getSetting,
  setSetting,
  hashPassword,
  getBeijingNow,
  formatDateYMD,
  getMondayOfDate,
  importParsedData,
  refreshMissingCoversAsync
} from './db.mjs';
import { parseExcelBuffer, parseLockHours, exportExcelBuffer } from './excelSync.mjs';
import {
  COVERS_DIR,
  searchCoversOnline,
  cacheRemoteImage,
  ensureGameCover,
  getDefaultCoverByCategory
} from './coverSearch.mjs';
import { lookupBoardGameSmart, cacheGstoneCover } from './gstoneService.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 8088);
const ADMIN_SECRET = crypto.randomBytes(24).toString('hex');

initDatabase();

// SSE Connected Clients
const sseClients = new Set();
function broadcastEvent(type, payload = {}) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25000);

function createAdminToken() {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', ADMIN_SECRET + getSetting('admin_password_hash')).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminReq(req) {
  const token = req.headers['x-admin-token'];
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = crypto.createHmac('sha256', ADMIN_SECRET + getSetting('admin_password_hash')).update(expStr).digest('hex');
  return sig === expected;
}

function sendJson(req, res, statusCode, obj) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  const acceptEnc = req.headers['accept-encoding'] || '';
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  if (raw.length > 1024 && acceptEnc.includes('gzip')) {
    const gz = zlib.gzipSync(raw);
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(statusCode, headers);
    res.end(gz);
  } else {
    res.writeHead(statusCode, headers);
    res.end(raw);
  }
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('请求数据过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const str = Buffer.concat(chunks).toString('utf8');
        resolve(str ? JSON.parse(str) : {});
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function getSpecialRoleTitle(category) {
  switch (category) {
    case '德美毛': return '讲规人';
    case '狼人杀': return '主持人';
    case '血染钟楼': return '说书人';
    case '跑团': return 'KP';
    case '剧本杀': return 'DM';
    default: return '';
  }
}

function getEffectiveMahjongStock() {
  return Math.max(0, Number(getSetting('mahjong_club_stock', '1')));
}

function getEffectiveMahjongLockHours() {
  return Math.max(1, Number(getSetting('mahjong_lock_hours', '2')));
}

function getRowStartMin(t) {
  return typeof t.start_min === 'number' && t.start_min >= 0 ? t.start_min : Number(t.start_hour || 0) * 60;
}

function getRowEndMin(t) {
  return typeof t.end_min === 'number' && t.end_min > 0 ? t.end_min : Number(t.end_hour || 24) * 60;
}

function getRowStartLabel(t) {
  return t.start_time || `${String(t.start_hour).padStart(2, '0')}:00`;
}

function getRowEndLabel(t) {
  if (t.end_time) return t.end_time;
  const eh = Number(t.end_hour || 0);
  if (eh === 24) return '24:00';
  if (eh > 24) return `次日${String(eh - 24).padStart(2, '0')}:00`;
  return `${String(eh).padStart(2, '0')}:00`;
}

function formatEndMinLabel(endMin) {
  if (endMin === 1440) return '24:00';
  if (endMin > 1440) {
    const rem = endMin - 1440;
    return `次日${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
  }
  return `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
}

function parseAndValidateStartTime(rawStartTime, rawStartHour) {
  if (rawStartTime !== undefined && rawStartTime !== null && String(rawStartTime).trim() !== '') {
    const cleaned = String(rawStartTime).trim().replace(/：/g, ':');
    const match = cleaned.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) {
      return {
        ok: false,
        error: '时间格式不正确，请按 24 小时制 HH:mm 格式填写（例如 09:30 或 14:00）'
      };
    }
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
      return {
        ok: false,
        error: '无效的时间数值：小时需为 00-23，分钟需为 00-59（例如 10:30 或 14:00）'
      };
    }
    if (h < 6) {
      return {
        ok: false,
        error: '开局时间请选择 06:00 - 23:59 之间（若为下午场请使用 24 小时制，例如 14:00）'
      };
    }
    const startMin = h * 60 + m;
    return {
      ok: true,
      startHour: h,
      startMinute: m,
      startMin,
      startTime: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    };
  }

  const sh = Number(rawStartHour);
  if (!Number.isInteger(sh) || sh < 6 || sh > 23) {
    return { ok: false, error: '请选择或输入有效的开始时间（06:00 - 23:59）' };
  }
  return {
    ok: true,
    startHour: sh,
    startMinute: 0,
    startMin: sh * 60,
    startTime: `${String(sh).padStart(2, '0')}:00`
  };
}

function findPeakStockConflict(rows, startMin, endMin, stockLimit) {
  const points = [
    startMin,
    ...rows.map(getRowStartMin).filter(p => p > startMin && p < endMin)
  ];
  for (const p of points) {
    const overlapping = rows.filter(t => getRowStartMin(t) <= p && p < getRowEndMin(t));
    if (overlapping.length >= stockLimit) {
      return overlapping[0];
    }
  }
  return null;
}

function isTableTimeEnded(table, bjNow = getBeijingNow()) {
  const [y, m, d] = String(table.play_date || '').split('-').map(Number);
  if (!y || !m || !d) return false;
  const endMin = getRowEndMin(table);
  const endMs = new Date(y, m - 1, d, 0, endMin, 0).getTime();
  return bjNow.getTime() >= endMs;
}

function getHydratedTablesForWeek(weekKey, bjNow = getBeijingNow()) {
  const tables = db.prepare(`
    SELECT * FROM tables_room
    WHERE week_key = ?
    ORDER BY play_date ASC, start_hour ASC, id ASC
  `).all(weekKey);

  if (tables.length === 0) return [];
  const ids = tables.map(t => t.id);
  const placeholders = ids.map(() => '?').join(',');
  const players = db.prepare(`
    SELECT * FROM table_players
    WHERE table_id IN (${placeholders})
    ORDER BY id ASC
  `).all(...ids);

  const map = new Map();
  for (const t of tables) map.set(t.id, []);
  for (const p of players) {
    if (map.has(p.table_id)) map.get(p.table_id).push(p);
  }
  const hydrated = tables.map(t => {
    const timeEnded = isTableTimeEnded(t, bjNow);
    const isEnded = timeEnded || t.status === 'closed';
    return {
      ...t,
      start_min: getRowStartMin(t),
      end_min: getRowEndMin(t),
      start_time: getRowStartLabel(t),
      end_time: getRowEndLabel(t),
      time_ended: timeEnded,
      is_ended: isEnded,
      players: map.get(t.id) || []
    };
  });

  // Sort active/upcoming tables first (chronological by minute), and push ended/closed tables to the very bottom
  hydrated.sort((a, b) => {
    if (a.is_ended !== b.is_ended) return a.is_ended ? 1 : -1;
    if (a.play_date !== b.play_date) return a.play_date.localeCompare(b.play_date);
    if (a.start_min !== b.start_min) return a.start_min - b.start_min;
    return a.id - b.id;
  });

  return hydrated;
}

function resolveClubPokerGame(playDate, startMin, rawGameId, variantLabel = '') {
  if (rawGameId) {
    return db.prepare("SELECT * FROM games WHERE id = ? AND category = '扑克'").get(Number(rawGameId)) || null;
  }
  const clubPokers = db.prepare("SELECT * FROM games WHERE category = '扑克' AND is_available = 1 AND stock_count > 0").all();
  if (clubPokers.length === 0) return null;
  const preferGuandan = String(variantLabel).includes('掼蛋');
  clubPokers.sort((a, b) => {
    const aGd = a.name.includes('掼蛋') ? 1 : 0;
    const bGd = b.name.includes('掼蛋') ? 1 : 0;
    return preferGuandan ? bGd - aGd : aGd - bGd;
  });
  for (const g of clubPokers) {
    const endMin = startMin + g.lock_hours * 60;
    const sameDay = db.prepare(`
      SELECT * FROM tables_room
      WHERE play_date = ? AND game_id = ? AND game_source = '社内提供' AND status != 'closed'
    `).all(playDate, g.id);
    if (!findPeakStockConflict(sameDay, startMin, endMin, g.stock_count)) {
      return g;
    }
  }
  return clubPokers[0];
}

function checkGameInventory(playDate, startMin, lockHours, category, gameId, gameSource, excludeTableId = null) {
  const endMin = startMin + lockHours * 60;
  const warnings = [];

  if (gameSource === '待定') {
    warnings.push('⚠️ 您选择了【桌游待定】：若开局前无人主动提供该桌游，本局可能无法正常进行！');
  }

  if (gameSource !== '社内提供') {
    return { blocked: false, warnings };
  }

  if (category === '麻将') {
    const clubStock = getEffectiveMahjongStock();
    if (clubStock <= 0) {
      return { blocked: true, reason: '社内当前暂无可用麻将牌库存，请选择【自备】或【待定】。' };
    }
    const sameDayMahjong = db.prepare(`
      SELECT * FROM tables_room
      WHERE play_date = ? AND category = '麻将' AND game_source = '社内提供' AND status != 'closed'
        AND (? IS NULL OR id != ?)
    `).all(playDate, excludeTableId, excludeTableId);

    const lockedRows = sameDayMahjong.filter(t => t.status === 'locked');
    const conflictLocked = findPeakStockConflict(lockedRows, startMin, endMin, clubStock);
    if (conflictLocked) {
      return {
        blocked: true,
        reason: `社内麻将牌在 ${getRowStartLabel(conflictLocked)}-${getRowEndLabel(conflictLocked)} 已被满员桌抢先锁定，库存不足无法选择社内提供！`
      };
    }

    const openOverlapping = sameDayMahjong.filter(
      t => t.status === 'open' && getRowStartMin(t) < endMin && startMin < getRowEndMin(t)
    );
    if (openOverlapping.length > 0) {
      warnings.push(`🀄 注意：同时间段已有 ${openOverlapping.length} 桌社内麻将正在招募（社内共 ${clubStock} 副牌），第一个报满 4 人的桌将锁定使用，其余竞争桌将自动关闭！`);
    }

    const nonOverlapping = sameDayMahjong.filter(
      t => !(getRowStartMin(t) < endMin && startMin < getRowEndMin(t))
    );
    if (nonOverlapping.length > 0) {
      const desc = nonOverlapping.map(t => `${getRowStartLabel(t)}(${t.mahjong_rule || '麻将'})`).join('、');
      warnings.push(`⏰ 提醒：当天 ${desc} 已有社内麻将桌预约，前一桌可能未按时结束，请注意衔接！`);
    }

    return { blocked: false, warnings };
  }

  // Non-Mahjong club inventory game
  if (!gameId) {
    return { blocked: true, reason: '请选择社内已入库的具体桌游物资。' };
  }
  const game = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId);
  if (!game) {
    return { blocked: true, reason: '所选社内桌游不存在。' };
  }
  if (!game.is_available || game.stock_count <= 0) {
    return { blocked: true, reason: `《${game.name}》当前状态为【${game.status}】，暂未入库可借，请选择其他桌游或改为自备/待定。` };
  }

  const sameDayTables = db.prepare(`
    SELECT * FROM tables_room
    WHERE play_date = ? AND game_id = ? AND game_source = '社内提供' AND status != 'closed'
      AND (? IS NULL OR id != ?)
  `).all(playDate, gameId, excludeTableId, excludeTableId);

  const conflictRef = findPeakStockConflict(sameDayTables, startMin, endMin, game.stock_count);
  if (conflictRef) {
    return {
      blocked: true,
      reason: `库存不足：《${game.name}》当天 ${getRowStartLabel(conflictRef)} 已被借用（按时长上限锁定至 ${getRowEndLabel(conflictRef)}），该时段无法重复借用！`
    };
  }

  if (sameDayTables.length > 0) {
    const desc = sameDayTables.map(t => `${getRowStartLabel(t)}-${getRowEndLabel(t)}`).join('、');
    warnings.push(`⏰ 提醒：《${game.name}》当天其他时段（${desc}）已有预约，前一桌若超时可能尚未结束，请注意现场衔接！`);
  }

  return { blocked: false, warnings };
}

function getMemberSameDayConflicts(memberId, playDate, startMin, endMin, excludeTableId = null) {
  const rows = db.prepare(`
    SELECT DISTINCT tr.*
    FROM tables_room tr
    LEFT JOIN table_players tp ON tp.table_id = tr.id
    WHERE tr.play_date = ?
      AND tr.status != 'closed'
      AND (? IS NULL OR tr.id != ?)
      AND (tp.member_id = ? OR tr.special_role_member_id = ?)
    ORDER BY tr.start_hour ASC, tr.id ASC
  `).all(playDate, excludeTableId, excludeTableId, memberId, memberId);

  const lockedOverlap = rows.find(
    t => t.status === 'locked' && getRowStartMin(t) < endMin && startMin < getRowEndMin(t)
  );
  return { sameDayTables: rows, lockedOverlap };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const staticCache = new Map();

function serveStaticFile(req, res, filePath, cacheHeader = 'public, max-age=86400') {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const acceptEnc = req.headers['accept-encoding'] || '';
  const compressible = ['.html', '.js', '.css', '.json', '.svg'].includes(ext);
  const isHashedAsset = filePath.includes(`${path.sep}assets${path.sep}`);

  let entry = staticCache.get(filePath);
  if (!entry || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size) {
    const raw = fs.readFileSync(filePath);
    const gz = (compressible && raw.length > 1024) ? zlib.gzipSync(raw) : null;
    entry = { mtimeMs: stat.mtimeMs, size: stat.size, raw, gz };
    if (stat.size <= 2 * 1024 * 1024 && staticCache.size < 200) {
      staticCache.set(filePath, entry);
    }
  }

  const headers = {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html'
      ? 'no-cache'
      : (isHashedAsset ? 'public, max-age=31536000, immutable' : cacheHeader)
  };

  if (entry.gz && acceptEnc.includes('gzip')) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    res.end(entry.gz);
  } else {
    res.writeHead(200, headers);
    res.end(entry.raw);
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    if (pathname.startsWith('/api/poker/') || pathname.startsWith('/api/admin/poker/')) {
      return handlePokerRequest(req, res, db, verifyAdminReq);
    }
    if (pathname.startsWith('/api/quiz/') || pathname.startsWith('/api/admin/quiz/')) {
      return handleQuizRequest(req, res, db, verifyAdminReq);
    }

    // SSE Stream
    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('event: connected\ndata: {"ok":true}\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // Cover static files
    if (req.method === 'GET' && pathname.startsWith('/covers/')) {
      const safeName = path.basename(pathname);
      const imgPath = path.join(COVERS_DIR, safeName);
      if (serveStaticFile(req, res, imgPath, 'public, max-age=604800')) return;
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    // Bootstrap API
    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      const bjNow = getBeijingNow();
      const todayStr = formatDateYMD(bjNow);
      const currentMonday = getMondayOfDate(todayStr);
      const requestedWeek = urlObj.searchParams.get('week');
      const requestedTableId = Number(urlObj.searchParams.get('table') || 0);
      let tableWeek = '';
      if (!requestedWeek && requestedTableId > 0) {
        const tRow = db.prepare('SELECT week_key FROM tables_room WHERE id = ?').get(requestedTableId);
        if (tRow?.week_key) tableWeek = tRow.week_key;
      }
      const selectedWeek = requestedWeek && /^\d{4}-\d{2}-\d{2}$/.test(requestedWeek)
        ? getMondayOfDate(requestedWeek)
        : (tableWeek || currentMonday);

      const members = db.prepare('SELECT id, name, class_name, role, preferred_category, notes FROM members ORDER BY class_name ASC, id ASC').all();
      const games = db.prepare('SELECT * FROM games ORDER BY is_available DESC, COALESCE(seq, 9999) ASC, id ASC').all();
      const tables = getHydratedTablesForWeek(selectedWeek, bjNow);
      const weekRows = db.prepare('SELECT DISTINCT week_key FROM tables_room ORDER BY week_key DESC LIMIT 16').all();

      return sendJson(req, res, 200, {
        serverDate: todayStr,
        currentMonday,
        selectedWeek,
        members,
        games,
        mahjongConfig: {
          clubStock: getEffectiveMahjongStock(),
          lockHours: getEffectiveMahjongLockHours()
        },
        tables,
        activeWeeks: weekRows.map(r => r.week_key),
        lastSyncAt: getSetting('last_sync_at', '')
      });
    }

    // Self-Service Guest Registration for users not yet on the club roster
    if (req.method === 'POST' && pathname === '/api/members/register-guest') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').replace(/\s+/g, '').trim().slice(0, 20);
      const className = String(body.class_name || '社外/其他班').replace(/\s+/g, '').trim().slice(0, 30) || '社外/其他班';
      if (!name || name.length < 2) {
        return sendJson(req, res, 400, { error: '请输入真实姓名或常用称呼（至少 2 个字）' });
      }
      const existing = db.prepare('SELECT id, name, class_name, role, preferred_category, notes FROM members WHERE class_name = ? AND name = ?').get(className, name);
      if (existing) {
        return sendJson(req, res, 200, { ok: true, member: existing, existed: true });
      }
      const info = db.prepare(`
        INSERT INTO members (name, class_name, role, preferred_category, notes)
        VALUES (?, ?, '游客', '', '网页自助注册游客')
      `).run(name, className);
      const created = db.prepare('SELECT id, name, class_name, role, preferred_category, notes FROM members WHERE id = ?').get(Number(info.lastInsertRowid));
      broadcastEvent('catalog_updated', {});
      return sendJson(req, res, 201, { ok: true, member: created, existed: false });
    }

    // Online Cover Search & Cache API
    if (req.method === 'GET' && pathname === '/api/covers/search') {
      const q = (urlObj.searchParams.get('q') || '').trim();
      if (!q) return sendJson(req, res, 400, { error: '请输入搜索关键词' });
      const list = await searchCoversOnline(q, 6);
      return sendJson(req, res, 200, { items: list });
    }

    if (req.method === 'POST' && pathname === '/api/covers/cache') {
      const body = await readJsonBody(req);
      const localUrl = await cacheRemoteImage(body.remoteUrl, body.gameName || '');
      if (!localUrl) return sendJson(req, res, 400, { error: '该图片下载失败，请换一张试试' });
      return sendJson(req, res, 200, { coverUrl: localUrl });
    }

    // Gstone (集石) Smart Metadata & Cover Lookup API
    if (req.method === 'GET' && pathname === '/api/gstone/lookup') {
      const q = (urlObj.searchParams.get('q') || '').trim();
      if (!q) return sendJson(req, res, 400, { error: '请输入要查询的桌游名称' });
      const items = await lookupBoardGameSmart(q);
      return sendJson(req, res, 200, { items });
    }

    // Member Self-Service Upload / Share Own Board Game API
    if (req.method === 'POST' && pathname === '/api/games/contribute') {
      const body = await readJsonBody(req);
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(body.memberId));
      if (!member) return sendJson(req, res, 400, { error: '请先在右上角选择班级与姓名登录后再上传桌游' });

      const name = String(body.name || '').trim();
      if (!name) return sendJson(req, res, 400, { error: '请输入桌游名称' });
      const category = String(body.category || '德美毛').trim();
      const subCat = String(body.sub_category || category).trim();
      const minP = Math.max(2, Number(body.min_players) || 2);
      const maxP = Math.max(minP, Number(body.max_players) || 4);
      const durText = String(body.duration_text || '30-60分钟').trim();
      const lockH = body.lock_hours ? Math.max(1, Math.min(8, Number(body.lock_hours))) : parseLockHours(durText, category);
      const stock = Math.max(1, Math.min(20, Number(body.stock_count) || 1));
      const tagline = String(body.tagline || '').trim().slice(0, 120);
      const notes = String(body.notes || '').trim().slice(0, 200);

      let coverUrl = String(body.cover_url || '').trim();
      if (body.cover_base64 && typeof body.cover_base64 === 'string' && body.cover_base64.startsWith('data:image/')) {
        const cleanB64 = body.cover_base64.replace(/^data:image\/\w+;base64,/, '');
        const imgBuf = Buffer.from(cleanB64, 'base64');
        if (imgBuf.length > 500 && imgBuf.length <= 3 * 1024 * 1024) {
          const fname = `user_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.jpg`;
          fs.writeFileSync(path.join(COVERS_DIR, fname), imgBuf);
          coverUrl = `/covers/${fname}`;
        }
      } else if (coverUrl.startsWith('http')) {
        coverUrl = (await cacheGstoneCover(coverUrl, name)) || '';
      }
      if (!coverUrl) {
        coverUrl = await ensureGameCover(name, category);
      }

      const existing = db.prepare('SELECT * FROM games WHERE name = ?').get(name);
      if (existing) {
        if (!existing.is_available) {
          db.prepare(`
            UPDATE games
            SET category = ?, sub_category = ?, min_players = ?, max_players = ?, duration_text = ?,
                lock_hours = ?, tagline = CASE WHEN ? != '' THEN ? ELSE tagline END,
                source_type = '个人持有', holder = ?, contributor_member_id = ?,
                status = '已入库', is_available = 1, stock_count = ?, cover_url = ?,
                notes = CASE WHEN ? != '' THEN ? ELSE notes END
            WHERE id = ?
          `).run(
            category, subCat, minP, maxP, durText, lockH,
            tagline, tagline, member.name, member.id, stock, coverUrl || existing.cover_url,
            notes, notes, existing.id
          );
          broadcastEvent('catalog_updated', {});
          return sendJson(req, res, 200, { ok: true, id: existing.id, merged: 'upgraded' });
        } else {
          // Pool stock with existing holder
          const holders = existing.holder ? existing.holder.split('、') : [];
          if (!holders.includes(member.name)) holders.push(member.name);
          const nextStock = existing.stock_count + stock;
          db.prepare(`
            UPDATE games
            SET holder = ?, stock_count = ?,
                tagline = CASE WHEN ? != '' THEN ? ELSE tagline END,
                cover_url = CASE WHEN ? != '' THEN ? ELSE cover_url END
            WHERE id = ?
          `).run(
            holders.join('、'), nextStock,
            tagline, tagline,
            coverUrl, coverUrl,
            existing.id
          );
          broadcastEvent('catalog_updated', {});
          return sendJson(req, res, 200, { ok: true, id: existing.id, merged: 'pooled', stockCount: nextStock });
        }
      }

      const info = db.prepare(`
        INSERT INTO games (
          name, category, sub_category, min_players, max_players, duration_text,
          lock_hours, tagline, source_type, holder, contributor_member_id,
          status, is_available, stock_count, cover_url, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '个人持有', ?, ?, '已入库', 1, ?, ?, ?)
      `).run(
        name, category, subCat, minP, maxP, durText,
        lockH, tagline, member.name, member.id,
        stock, coverUrl, notes
      );
      broadcastEvent('catalog_updated', {});
      return sendJson(req, res, 201, { ok: true, id: Number(info.lastInsertRowid) });
    }

    const memberGameMatch = pathname.match(/^\/api\/games\/(\d+)\/mine$/);
    if (memberGameMatch && req.method === 'DELETE') {
      const gameId = Number(memberGameMatch[1]);
      const body = await readJsonBody(req).catch(() => ({}));
      const memberId = Number(body.memberId);
      const game = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId);
      if (!game) return sendJson(req, res, 404, { error: '桌游不存在' });
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
      const isOwner = member && (game.contributor_member_id === memberId || game.holder === member.name);
      if (!isOwner && !verifyAdminReq(req)) {
        return sendJson(req, res, 403, { error: '仅上传者本人或社长可撤回该桌游' });
      }
      db.prepare('DELETE FROM games WHERE id = ?').run(gameId);
      broadcastEvent('catalog_updated', {});
      return sendJson(req, res, 200, { ok: true });
    }

    // Precheck before creating table
    if (req.method === 'POST' && pathname === '/api/tables/precheck') {
      const body = await readJsonBody(req);
      const {
        creatorMemberId,
        playDate,
        startTime: rawStartTime,
        startHour: rawStartHour,
        category,
        gameId,
        gameSource,
        creatorJoinsSeat,
        creatorClaimsSpecial
      } = body;

      const parsedTime = parseAndValidateStartTime(rawStartTime, rawStartHour);
      if (!parsedTime.ok) {
        return sendJson(req, res, 200, { blocked: true, reason: parsedTime.error, warnings: [] });
      }
      const { startMin } = parsedTime;

      let resolvedGameId = gameId ? Number(gameId) : null;
      let lockHours = 2;
      if (category === '麻将') {
        lockHours = getEffectiveMahjongLockHours();
      } else if (category === '扑克' && gameSource === '社内提供') {
        const pg = resolveClubPokerGame(playDate, startMin, resolvedGameId, body.pokerVariant || body.gameName || '');
        if (!pg) {
          return sendJson(req, res, 200, {
            blocked: true,
            reason: '社内扑克当前暂未入库（可在社长后台开启入库，或改选【自备/待定】）',
            warnings: []
          });
        }
        resolvedGameId = pg.id;
        lockHours = pg.lock_hours;
      } else if (gameSource === '社内提供' && resolvedGameId) {
        const g = db.prepare('SELECT lock_hours FROM games WHERE id = ?').get(resolvedGameId);
        if (g) lockHours = g.lock_hours;
      } else if (body.lockHours) {
        lockHours = Math.max(1, Math.min(8, Number(body.lockHours) || 2));
      }

      const endMin = startMin + lockHours * 60;
      const inv = checkGameInventory(playDate, startMin, lockHours, category, resolvedGameId, gameSource);
      if (inv.blocked) {
        return sendJson(req, res, 200, { blocked: true, reason: inv.reason, warnings: [] });
      }

      const warnings = [...inv.warnings];
      if (creatorMemberId && (creatorJoinsSeat || creatorClaimsSpecial)) {
        const { sameDayTables, lockedOverlap } = getMemberSameDayConflicts(
          Number(creatorMemberId),
          playDate,
          startMin,
          endMin
        );
        if (lockedOverlap) {
          return sendJson(req, res, 200, {
            blocked: true,
            reason: `您在当天 ${getRowStartLabel(lockedOverlap)}-${getRowEndLabel(lockedOverlap)} 已有满员锁定的麻将桌，无法在同一时段参与新桌！`,
            warnings: []
          });
        }
        if (sameDayTables.length > 0) {
          const joinedDesc = sameDayTables.map(t => `${getRowStartLabel(t)}《${t.game_name}》`).join('、');
          warnings.push(`📋 您当天已经报名了 ${joinedDesc}，请注意合理安排时间！`);
        }
      }

      return sendJson(req, res, 200, { blocked: false, warnings, lockHours });
    }

    // Create Table
    if (req.method === 'POST' && pathname === '/api/tables') {
      const body = await readJsonBody(req);
      const creatorId = Number(body.creatorMemberId);
      const creator = db.prepare('SELECT * FROM members WHERE id = ?').get(creatorId);
      if (!creator) return sendJson(req, res, 400, { error: '请先选择班级与姓名登录' });

      const playDate = String(body.playDate || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(playDate)) return sendJson(req, res, 400, { error: '请选择有效的组局日期' });

      const parsedTime = parseAndValidateStartTime(body.startTime, body.startHour);
      if (!parsedTime.ok) {
        return sendJson(req, res, 400, { error: parsedTime.error });
      }
      const { startHour, startMin, startTime } = parsedTime;

      const category = String(body.category || '').trim();
      const gameSource = String(body.gameSource || '').trim();
      if (!['社内提供', '自备', '待定'].includes(gameSource)) {
        return sendJson(req, res, 400, { error: '请选择桌游来源' });
      }

      let gameId = body.gameId ? Number(body.gameId) : null;
      let gameName = String(body.gameName || '').trim();
      let minPlayers = Math.max(2, Number(body.minPlayers) || 2);
      let maxPlayers = Math.max(minPlayers, Number(body.maxPlayers) || 4);
      let lockHours = Math.max(1, Math.min(8, Number(body.lockHours) || 2));
      let mahjongRule = String(body.mahjongRule || '').trim();
      let pokerVariant = String(body.pokerVariant || '').trim();
      let coverUrl = String(body.coverUrl || '').trim();
      let tagline = String(body.tagline || '').trim().slice(0, 120);

      if (category === '麻将') {
        if (!mahjongRule) return sendJson(req, res, 400, { error: '请选择或填写麻将规则类型' });
        minPlayers = 4;
        maxPlayers = 4;
        lockHours = getEffectiveMahjongLockHours();
        gameName = `麻将 · ${mahjongRule}`;
        gameId = null;
        if (!coverUrl) coverUrl = getDefaultCoverByCategory('麻将', mahjongRule);
      } else if (category === '扑克') {
        if (!pokerVariant && !gameName) return sendJson(req, res, 400, { error: '请选择或输入扑克具体玩法（如掼蛋、斗地主等）' });
        const variantLabel = pokerVariant || gameName;
        if (gameSource === '社内提供') {
          const clubPoker = resolveClubPokerGame(playDate, startMin, gameId, variantLabel);
          if (!clubPoker) {
            return sendJson(req, res, 400, { error: '社内扑克当前暂未入库（可在社长后台开启入库，或改选【自备/待定】）' });
          }
          gameId = clubPoker.id;
          lockHours = clubPoker.lock_hours;
        } else {
          gameId = null;
        }
        gameName = variantLabel.startsWith('扑克') ? variantLabel : `扑克 · ${variantLabel}`;
        if (!coverUrl) {
          coverUrl = await ensureGameCover(variantLabel, '扑克', variantLabel);
        }
      } else {
        if (gameSource === '社内提供') {
          const g = gameId ? db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) : null;
          if (!g) return sendJson(req, res, 400, { error: '请选择社内已入库的桌游' });
          gameName = g.name;
          minPlayers = Math.max(2, g.min_players);
          maxPlayers = Math.min(Math.max(minPlayers, Number(body.maxPlayers) || g.max_players), Math.max(g.max_players, 18));
          lockHours = g.lock_hours;
          if (!coverUrl) coverUrl = g.cover_url;
          if (!tagline && g.tagline) tagline = g.tagline;
        } else {
          gameId = null;
          if (!gameName) return sendJson(req, res, 400, { error: '请输入桌游/剧本/模组名称' });
          if (!coverUrl) {
            coverUrl = await ensureGameCover(gameName, category);
          } else if (coverUrl.startsWith('http')) {
            coverUrl = (await cacheRemoteImage(coverUrl, gameName)) || getDefaultCoverByCategory(category);
          }
        }
      }

      if (tagline.includes('动物社交潜规则') && !gameName.includes('动物礼仪师')) {
        tagline = '';
      }

      const endMin = startMin + lockHours * 60;
      const endHour = Math.ceil(endMin / 60);
      const endTime = formatEndMinLabel(endMin);
      const creatorMode = String(body.creatorMode || 'player');
      // creatorMode:
      // - 'player': creator takes a player seat, special role left open
      // - 'player_and_special': creator takes a player seat AND claims special role (for 德美毛 讲规人上桌)
      // - 'special_only': creator claims non-seated special role (场外讲规人 / DM / KP / 说书人 / 主持人) without taking a player seat

      const creatorJoinsSeat = creatorMode === 'player' || creatorMode === 'player_and_special';
      const creatorClaimsSpecial = creatorMode === 'player_and_special' || creatorMode === 'special_only';

      db.exec('BEGIN IMMEDIATE');
      try {
        const inv = checkGameInventory(playDate, startMin, lockHours, category, gameId, gameSource);
        if (inv.blocked) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, { error: inv.reason });
        }

        if (creatorJoinsSeat || creatorClaimsSpecial) {
          const { lockedOverlap } = getMemberSameDayConflicts(creatorId, playDate, startMin, endMin);
          if (lockedOverlap) {
            db.exec('ROLLBACK');
            return sendJson(req, res, 400, {
              error: `您在当天 ${getRowStartLabel(lockedOverlap)}-${getRowEndLabel(lockedOverlap)} 已有满员锁定的麻将桌，无法分身参加同时间其他桌！`
            });
          }
        }

        const specialRoleTitle = getSpecialRoleTitle(category);
        const specialMemberId = (specialRoleTitle && creatorClaimsSpecial) ? creator.id : null;
        const specialName = specialMemberId ? creator.name : '';
        const specialClass = specialMemberId ? creator.class_name : '';
        const specialSeated = (specialMemberId && creatorJoinsSeat) ? 1 : 0;
        const sourceProvider = gameSource === '自备' ? (String(body.sourceProvider || '').trim() || creator.name) : '';
        const weekKey = getMondayOfDate(playDate);
        const nowIso = new Date().toISOString();

        const info = db.prepare(`
          INSERT INTO tables_room (
            week_key, play_date, start_hour, end_hour, start_time, end_time, start_min, end_min, lock_hours,
            category, game_id, game_name, cover_url, tagline, game_source, source_provider,
            min_players, max_players, mahjong_rule, poker_variant,
            special_role_title, special_role_member_id, special_role_name, special_role_class, special_role_seated,
            notes, creator_member_id, creator_name, creator_class, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
        `).run(
          weekKey, playDate, startHour, endHour, startTime, endTime, startMin, endMin, lockHours,
          category, gameId, gameName, coverUrl || getDefaultCoverByCategory(category), tagline, gameSource, sourceProvider,
          minPlayers, maxPlayers, mahjongRule, pokerVariant,
          specialRoleTitle, specialMemberId, specialName, specialClass, specialSeated,
          String(body.notes || '').trim(), creator.id, creator.name, creator.class_name, nowIso
        );

        const tableId = Number(info.lastInsertRowid);
        if (creatorJoinsSeat) {
          db.prepare(`
            INSERT INTO table_players (table_id, member_id, member_name, member_class, joined_at)
            VALUES (?, ?, ?, ?, ?)
          `).run(tableId, creator.id, creator.name, creator.class_name, nowIso);
        }

        db.exec('COMMIT');
        broadcastEvent('tables_updated', { weekKey });
        return sendJson(req, res, 201, { ok: true, tableId, weekKey });
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }
    }

    // Join Table
    const joinMatch = pathname.match(/^\/api\/tables\/(\d+)\/join$/);
    if (req.method === 'POST' && joinMatch) {
      const tableId = Number(joinMatch[1]);
      const body = await readJsonBody(req);
      const memberId = Number(body.memberId);
      const forceConfirm = Boolean(body.forceConfirm);

      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
      if (!member) return sendJson(req, res, 400, { error: '请先选择姓名登录' });

      db.exec('BEGIN IMMEDIATE');
      try {
        const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
        if (!table) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 404, { error: '该牌桌不存在或已被删除' });
        }
        if (table.status !== 'open') {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, { error: table.status === 'locked' ? '该麻将桌已满员锁定' : `该牌桌已关闭（${table.close_reason || '已结束招募'}）` });
        }
        if (isTableTimeEnded(table)) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, { error: '本场活动已结束' });
        }

        const currentPlayers = db.prepare('SELECT * FROM table_players WHERE table_id = ?').all(tableId);
        if (currentPlayers.some(p => p.member_id === memberId)) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, { error: '您已经在座位上了' });
        }
        if (currentPlayers.length >= table.max_players) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, { error: '该桌座位已满' });
        }

        const tStartMin = getRowStartMin(table);
        const tEndMin = getRowEndMin(table);
        const { sameDayTables, lockedOverlap } = getMemberSameDayConflicts(
          memberId,
          table.play_date,
          tStartMin,
          tEndMin,
          tableId
        );

        if (lockedOverlap) {
          db.exec('ROLLBACK');
          return sendJson(req, res, 400, {
            error: `您在当天 ${getRowStartLabel(lockedOverlap)}-${getRowEndLabel(lockedOverlap)} 已有满员锁定的麻将桌，无法再报名同时间段其他牌桌！`
          });
        }

        if (sameDayTables.length > 0 && !forceConfirm) {
          db.exec('ROLLBACK');
          const listStr = sameDayTables.map(t => `${getRowStartLabel(t)}《${t.game_name}》`).join('、');
          return sendJson(req, res, 200, {
            needConfirm: true,
            warning: `您当天已报名 ${listStr}，确定同时报名本桌吗？请注意合理安排时间！`
          });
        }

        const nowIso = new Date().toISOString();
        db.prepare(`
          INSERT INTO table_players (table_id, member_id, member_name, member_class, joined_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(tableId, member.id, member.name, member.class_name, nowIso);

        // If this member was previously holding an unseated special role on a 德美毛 table and now sits down, mark seated=1
        if (table.special_role_member_id === member.id && table.category === '德美毛') {
          db.prepare('UPDATE tables_room SET special_role_seated = 1 WHERE id = ?').run(tableId);
        }

        let lockedNow = false;
        let autoClosedCount = 0;
        let autoExitedCount = 0;

        const newCount = currentPlayers.length + 1;
        if (table.category === '麻将' && newCount >= table.max_players) {
          lockedNow = true;
          db.prepare("UPDATE tables_room SET status = 'locked' WHERE id = ?").run(tableId);

          const allFourIds = [...currentPlayers.map(p => p.member_id), member.id];

          // 1. Auto-exit all 4 players from overlapping OPEN tables on the same day
          const sameDayOpenTables = db.prepare(`
            SELECT * FROM tables_room
            WHERE play_date = ? AND id != ? AND status = 'open'
          `).all(table.play_date, tableId);
          const overlappingOpenTables = sameDayOpenTables.filter(
            ot => getRowStartMin(ot) < tEndMin && tStartMin < getRowEndMin(ot)
          );

          for (const ot of overlappingOpenTables) {
            for (const pid of allFourIds) {
              const delInfo = db.prepare('DELETE FROM table_players WHERE table_id = ? AND member_id = ?').run(ot.id, pid);
              if (delInfo.changes > 0) autoExitedCount += delInfo.changes;
              if (ot.special_role_member_id === pid) {
                db.prepare(`
                  UPDATE tables_room
                  SET special_role_member_id = NULL, special_role_name = '', special_role_class = '', special_role_seated = 0
                  WHERE id = ?
                `).run(ot.id);
              }
            }
          }

          // 2. If club Mahjong tiles used, close competing open club Mahjong tables whose time slots now exceed stock
          if (table.game_source === '社内提供') {
            const clubStock = getEffectiveMahjongStock();
            const openClubMahjong = db.prepare(`
              SELECT * FROM tables_room
              WHERE play_date = ? AND id != ? AND category = '麻将' AND game_source = '社内提供' AND status = 'open'
            `).all(table.play_date, tableId);

            const lockedClubMahjong = db.prepare(`
              SELECT * FROM tables_room
              WHERE play_date = ? AND category = '麻将' AND game_source = '社内提供' AND status = 'locked'
            `).all(table.play_date);

            for (const cand of openClubMahjong) {
              const exhausted = Boolean(
                findPeakStockConflict(lockedClubMahjong, getRowStartMin(cand), getRowEndMin(cand), clubStock)
              );
              if (exhausted) {
                db.prepare(`
                  UPDATE tables_room
                  SET status = 'closed', close_reason = '社内唯一麻将牌已被满员桌抢先锁定，本桌自动关闭'
                  WHERE id = ?
                `).run(cand.id);
                autoClosedCount++;
              }
            }
          }
        }

        db.exec('COMMIT');
        broadcastEvent('tables_updated', { weekKey: table.week_key });
        return sendJson(req, res, 200, { ok: true, lockedNow, autoClosedCount, autoExitedCount });
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }
    }

    // Leave Table
    const leaveMatch = pathname.match(/^\/api\/tables\/(\d+)\/leave$/);
    if (req.method === 'POST' && leaveMatch) {
      const tableId = Number(leaveMatch[1]);
      const body = await readJsonBody(req);
      const memberId = Number(body.memberId);

      const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
      if (!table) return sendJson(req, res, 404, { error: '牌桌不存在' });
      if (table.status === 'locked') {
        return sendJson(req, res, 400, { error: '麻将桌已满员锁定，无法自行取消！如有急事请联系社长解锁调整。' });
      }
      if (table.status === 'closed') {
        return sendJson(req, res, 400, { error: '该牌桌已关闭' });
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM table_players WHERE table_id = ? AND member_id = ?').run(tableId, memberId);
        if (table.special_role_member_id === memberId && table.special_role_seated === 1) {
          db.prepare(`
            UPDATE tables_room
            SET special_role_member_id = NULL, special_role_name = '', special_role_class = '', special_role_seated = 0
            WHERE id = ?
          `).run(tableId);
        }
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }

      broadcastEvent('tables_updated', { weekKey: table.week_key });
      return sendJson(req, res, 200, { ok: true });
    }

    // Claim or Leave Special Role (讲规人 / 主持人 / 说书人 / KP / DM)
    const roleMatch = pathname.match(/^\/api\/tables\/(\d+)\/special-role$/);
    if (req.method === 'POST' && roleMatch) {
      const tableId = Number(roleMatch[1]);
      const body = await readJsonBody(req);
      const memberId = Number(body.memberId);
      const action = String(body.action || 'claim'); // 'claim' | 'leave'
      const seated = Boolean(body.seated); // for 德美毛: true = 占座边玩边讲, false = 场外纯讲规
      const forceConfirm = Boolean(body.forceConfirm);

      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
      if (!member) return sendJson(req, res, 400, { error: '请先登录' });

      const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
      if (!table || !table.special_role_title) return sendJson(req, res, 400, { error: '该牌桌无此特殊角色栏位' });
      if (table.status !== 'open') return sendJson(req, res, 400, { error: '牌桌已锁定或关闭' });

      if (action === 'leave') {
        if (table.special_role_member_id !== memberId) {
          return sendJson(req, res, 403, { error: '您不是当前担任者' });
        }
        db.prepare(`
          UPDATE tables_room
          SET special_role_member_id = NULL, special_role_name = '', special_role_class = '', special_role_seated = 0
          WHERE id = ?
        `).run(tableId);
        broadcastEvent('tables_updated', { weekKey: table.week_key });
        return sendJson(req, res, 200, { ok: true });
      }

      if (table.special_role_member_id && table.special_role_member_id !== memberId) {
        return sendJson(req, res, 400, { error: `已有 ${table.special_role_name} 担任${table.special_role_title}` });
      }

      const players = db.prepare('SELECT * FROM table_players WHERE table_id = ?').all(tableId);
      const alreadySeated = players.some(p => p.member_id === memberId);

      const { sameDayTables, lockedOverlap } = getMemberSameDayConflicts(
        memberId,
        table.play_date,
        getRowStartMin(table),
        getRowEndMin(table),
        tableId
      );
      if (lockedOverlap) {
        return sendJson(req, res, 400, { error: `您在当天 ${getRowStartLabel(lockedOverlap)}-${getRowEndLabel(lockedOverlap)} 已有锁定的麻将桌！` });
      }
      if (!alreadySeated && sameDayTables.length > 0 && !forceConfirm) {
        const listStr = sameDayTables.map(t => `${getRowStartLabel(t)}《${t.game_name}》`).join('、');
        return sendJson(req, res, 200, {
          needConfirm: true,
          warning: `您当天已报名 ${listStr}，确定担任本桌【${table.special_role_title}】吗？请注意安排时间！`
        });
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        const wantSeated = table.category === '德美毛' ? (alreadySeated || seated) : false;
        if (wantSeated && !alreadySeated) {
          if (players.length >= table.max_players) {
            db.exec('ROLLBACK');
            return sendJson(req, res, 400, { error: '玩家座位已满，您可以选择【仅场外讲规（不占座）】！' });
          }
          db.prepare(`
            INSERT INTO table_players (table_id, member_id, member_name, member_class, joined_at)
            VALUES (?, ?, ?, ?, ?)
          `).run(tableId, member.id, member.name, member.class_name, new Date().toISOString());
        }
        db.prepare(`
          UPDATE tables_room
          SET special_role_member_id = ?, special_role_name = ?, special_role_class = ?, special_role_seated = ?
          WHERE id = ?
        `).run(member.id, member.name, member.class_name, wantSeated ? 1 : 0, tableId);
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }

      broadcastEvent('tables_updated', { weekKey: table.week_key });
      return sendJson(req, res, 200, { ok: true });
    }

    // Volunteer to provide board game for a '待定' table
    const provideMatch = pathname.match(/^\/api\/tables\/(\d+)\/provide-game$/);
    if (req.method === 'POST' && provideMatch) {
      const tableId = Number(provideMatch[1]);
      const body = await readJsonBody(req);
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(body.memberId));
      if (!member) return sendJson(req, res, 400, { error: '请先登录' });
      const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
      if (!table || table.status === 'closed') return sendJson(req, res, 400, { error: '牌桌不可操作' });

      db.prepare("UPDATE tables_room SET game_source = '自备', source_provider = ? WHERE id = ?")
        .run(member.name, tableId);
      broadcastEvent('tables_updated', { weekKey: table.week_key });
      return sendJson(req, res, 200, { ok: true });
    }

    // Creator or Admin edit table (name, max players, tagline, cover, notes, date, start time, duration)
    const editMatch = pathname.match(/^\/api\/tables\/(\d+)\/(?:edit|reschedule)$/);
    if (req.method === 'POST' && editMatch) {
      const tableId = Number(editMatch[1]);
      const body = await readJsonBody(req);
      const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
      if (!table) return sendJson(req, res, 404, { error: '牌桌不存在' });

      const isAdmin = verifyAdminReq(req);
      const memberId = Number(body.memberId || 0);
      const isCreator = memberId > 0 && table.creator_member_id === memberId;

      if (!isAdmin && !isCreator) {
        return sendJson(req, res, 403, { error: '仅发起人（桌主）本人或社长管理可编辑本场活动' });
      }
      if (!isAdmin && table.status === 'closed') {
        return sendJson(req, res, 400, { error: '该牌桌已关闭，无法编辑' });
      }

      const nextGameName = body.gameName !== undefined ? String(body.gameName).trim() : table.game_name;
      if (!nextGameName) {
        return sendJson(req, res, 400, { error: '请填写活动 / 桌游名称' });
      }
      if (nextGameName.length > 80) {
        return sendJson(req, res, 400, { error: '活动名称请控制在 80 字以内' });
      }

      const seatedPlayers = db.prepare('SELECT * FROM table_players WHERE table_id = ?').all(tableId);
      const seatedCount = seatedPlayers.length;

      const nextMaxPlayers = body.maxPlayers !== undefined ? Number(body.maxPlayers) : table.max_players;
      if (!Number.isInteger(nextMaxPlayers) || nextMaxPlayers < 2 || nextMaxPlayers > 24) {
        return sendJson(req, res, 400, { error: '人数上限须为 2 ~ 24 之间的整数' });
      }
      if (nextMaxPlayers < seatedCount) {
        return sendJson(req, res, 400, {
          error: `当前已有 ${seatedCount} 人报名入座，人数上限不能小于已入座人数（${seatedCount} 人）`
        });
      }

      const nextMinPlayers = body.minPlayers !== undefined
        ? Math.max(2, Math.min(nextMaxPlayers, Number(body.minPlayers) || 2))
        : Math.min(table.min_players, nextMaxPlayers);

      const nextPlayDate = String(body.playDate || table.play_date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextPlayDate)) {
        return sendJson(req, res, 400, { error: '请选择有效的组局日期' });
      }

      const parsedTime = (body.startTime !== undefined || body.startHour !== undefined)
        ? parseAndValidateStartTime(body.startTime, body.startHour)
        : {
            ok: true,
            startHour: table.start_hour,
            startMin: getRowStartMin(table),
            startTime: getRowStartLabel(table)
          };
      if (!parsedTime.ok) {
        return sendJson(req, res, 400, { error: parsedTime.error });
      }

      const nextLockHours = body.lockHours !== undefined
        ? Math.max(1, Math.min(8, Number(body.lockHours) || table.lock_hours))
        : table.lock_hours;
      const { startHour, startMin, startTime } = parsedTime;
      const endMin = startMin + nextLockHours * 60;
      const endHour = Math.ceil(endMin / 60);
      const endTime = formatEndMinLabel(endMin);
      const nextWeekKey = getMondayOfDate(nextPlayDate);

      const timeChanged =
        nextPlayDate !== table.play_date ||
        startMin !== getRowStartMin(table) ||
        nextLockHours !== table.lock_hours;

      if (!isAdmin && table.status === 'locked' && (timeChanged || nextMaxPlayers !== table.max_players)) {
        return sendJson(req, res, 400, {
          error: '麻将桌已满员锁定，仅可修改活动名称与备注；如需改时间或人数上限请联系社长操作'
        });
      }

      let nextCoverUrl = body.coverUrl !== undefined ? String(body.coverUrl).trim() : table.cover_url;
      if (nextCoverUrl && nextCoverUrl.startsWith('http')) {
        nextCoverUrl = (await cacheRemoteImage(nextCoverUrl, nextGameName)) || table.cover_url;
      }
      if (!nextCoverUrl) nextCoverUrl = table.cover_url;

      const nextTagline = body.tagline !== undefined
        ? String(body.tagline).trim().slice(0, 120)
        : (table.tagline || '');
      const nextNotes = body.notes !== undefined ? String(body.notes).trim() : table.notes;

      let nextMahjongRule = table.mahjong_rule || '';
      if (table.category === '麻将' && nextGameName !== table.game_name) {
        const stripped = nextGameName.replace(/^麻将\s*[·•\-]\s*/, '').trim();
        if (stripped) nextMahjongRule = stripped;
      }
      let nextPokerVariant = table.poker_variant || '';
      if (table.category === '扑克' && nextGameName !== table.game_name) {
        const stripped = nextGameName.replace(/^扑克\s*[·•\-]\s*/, '').trim();
        if (stripped) nextPokerVariant = stripped;
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        if (timeChanged) {
          const inv = checkGameInventory(
            nextPlayDate,
            startMin,
            nextLockHours,
            table.category,
            table.game_id,
            table.game_source,
            tableId
          );
          if (inv.blocked) {
            db.exec('ROLLBACK');
            return sendJson(req, res, 400, { error: inv.reason });
          }

          if (!isAdmin) {
            for (const sp of seatedPlayers) {
              const { lockedOverlap } = getMemberSameDayConflicts(sp.member_id, nextPlayDate, startMin, endMin, tableId);
              if (lockedOverlap) {
                db.exec('ROLLBACK');
                return sendJson(req, res, 400, {
                  error: `桌内成员【${sp.member_name}】在 ${nextPlayDate} ${getRowStartLabel(lockedOverlap)}-${getRowEndLabel(lockedOverlap)} 已有满员锁定的麻将桌，无法改到该冲突时段！`
                });
              }
            }
          }
        }

        db.prepare(`
          UPDATE tables_room
          SET game_name = ?, max_players = ?, min_players = ?,
              mahjong_rule = ?, poker_variant = ?, cover_url = ?, tagline = ?, notes = ?,
              week_key = ?, play_date = ?, start_hour = ?, end_hour = ?,
              start_time = ?, end_time = ?, start_min = ?, end_min = ?, lock_hours = ?
          WHERE id = ?
        `).run(
          nextGameName, nextMaxPlayers, nextMinPlayers,
          nextMahjongRule, nextPokerVariant, nextCoverUrl, nextTagline, nextNotes,
          nextWeekKey, nextPlayDate, startHour, endHour,
          startTime, endTime, startMin, endMin, nextLockHours,
          tableId
        );
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }

      broadcastEvent('tables_updated', { weekKey: table.week_key });
      if (nextWeekKey !== table.week_key) {
        broadcastEvent('tables_updated', { weekKey: nextWeekKey });
      }
      return sendJson(req, res, 200, {
        ok: true,
        weekKey: nextWeekKey,
        playDate: nextPlayDate,
        startTime,
        endTime,
        gameName: nextGameName,
        maxPlayers: nextMaxPlayers
      });
    }

    // Creator cancel own open table
    const cancelMatch = pathname.match(/^\/api\/tables\/(\d+)\/cancel$/);
    if (req.method === 'POST' && cancelMatch) {
      const tableId = Number(cancelMatch[1]);
      const body = await readJsonBody(req);
      const memberId = Number(body.memberId);
      const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
      if (!table) return sendJson(req, res, 404, { error: '牌桌不存在' });
      if (table.creator_member_id !== memberId) {
        return sendJson(req, res, 403, { error: '只有创建者本人或社长可以取消该桌' });
      }
      if (table.status === 'locked') {
        return sendJson(req, res, 400, { error: '麻将桌已满员锁定，请联系社长操作' });
      }
      db.prepare('DELETE FROM tables_room WHERE id = ?').run(tableId);
      broadcastEvent('tables_updated', { weekKey: table.week_key });
      return sendJson(req, res, 200, { ok: true });
    }

    // ================= ADMIN ROUTES =================
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      const body = await readJsonBody(req);
      const pw = String(body.password || '');
      if (hashPassword(pw) !== getSetting('admin_password_hash')) {
        return sendJson(req, res, 401, { error: '社长管理密码不正确' });
      }
      return sendJson(req, res, 200, { ok: true, token: createAdminToken() });
    }

    if (pathname.startsWith('/api/admin/')) {
      if (!verifyAdminReq(req)) {
        return sendJson(req, res, 401, { error: '社长管理登录已过期，请重新输入密码' });
      }

      if (req.method === 'POST' && pathname === '/api/admin/password') {
        const body = await readJsonBody(req);
        const nextPw = String(body.newPassword || '').trim();
        if (nextPw.length < 4) return sendJson(req, res, 400, { error: '新密码至少 4 位字符' });
        setSetting('admin_password_hash', hashPassword(nextPw));
        return sendJson(req, res, 200, { ok: true, token: createAdminToken() });
      }

      if (req.method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await readJsonBody(req);
        if (body.mahjongClubStock !== undefined) {
          setSetting('mahjong_club_stock', Math.max(0, Number(body.mahjongClubStock) || 0));
        }
        if (body.mahjongLockHours !== undefined) {
          setSetting('mahjong_lock_hours', Math.max(1, Math.min(8, Number(body.mahjongLockHours) || 2)));
        }
        broadcastEvent('catalog_updated', {});
        return sendJson(req, res, 200, { ok: true });
      }

      // Admin Members CRUD
      if (req.method === 'POST' && pathname === '/api/admin/members') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const className = String(body.class_name || '').trim();
        if (!name || !className) return sendJson(req, res, 400, { error: '请填写班级和姓名' });
        try {
          const info = db.prepare(`
            INSERT INTO members (name, class_name, role, preferred_category, notes)
            VALUES (?, ?, ?, ?, ?)
          `).run(
            name,
            className,
            String(body.role || '普通成员').trim() || '普通成员',
            String(body.preferred_category || '').trim(),
            String(body.notes || '').trim()
          );
          broadcastEvent('catalog_updated', {});
          return sendJson(req, res, 201, { ok: true, id: Number(info.lastInsertRowid) });
        } catch (e) {
          if (String(e.message).includes('UNIQUE')) {
            return sendJson(req, res, 400, { error: `【${className} - ${name}】已存在于花名册中` });
          }
          throw e;
        }
      }

      const adminMemberMatch = pathname.match(/^\/api\/admin\/members\/(\d+)$/);
      if (adminMemberMatch && req.method === 'PUT') {
        const id = Number(adminMemberMatch[1]);
        const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
        if (!existing) return sendJson(req, res, 404, { error: '成员不存在' });
        const body = await readJsonBody(req);
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        const className = body.class_name !== undefined ? String(body.class_name).trim() : existing.class_name;
        const role = body.role !== undefined ? (String(body.role).trim() || '普通成员') : existing.role;
        const pref = body.preferred_category !== undefined ? String(body.preferred_category).trim() : existing.preferred_category;
        const notes = body.notes !== undefined ? String(body.notes).trim() : existing.notes;
        if (!name || !className) return sendJson(req, res, 400, { error: '班级与姓名不能为空' });
        db.prepare(`
          UPDATE members SET name = ?, class_name = ?, role = ?, preferred_category = ?, notes = ?
          WHERE id = ?
        `).run(name, className, role, pref, notes, id);
        db.prepare('UPDATE forum_posts SET author_name = ?, author_class = ?, author_role = ? WHERE author_member_id = ?').run(name, className, role, id);
        db.prepare('UPDATE forum_replies SET author_name = ?, author_class = ?, author_role = ? WHERE author_member_id = ?').run(name, className, role, id);
        broadcastEvent('catalog_updated', {});
        broadcastEvent('forum_updated', {});
        return sendJson(req, res, 200, { ok: true });
      }

      if (adminMemberMatch && req.method === 'DELETE') {
        const id = Number(adminMemberMatch[1]);
        db.prepare('DELETE FROM members WHERE id = ?').run(id);
        broadcastEvent('catalog_updated', {});
        return sendJson(req, res, 200, { ok: true });
      }

      // Admin Games CRUD
      if (req.method === 'POST' && pathname === '/api/admin/games') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const category = String(body.category || '德美毛').trim();
        if (!name) return sendJson(req, res, 400, { error: '请输入桌游名称' });
        const minP = Math.max(2, Number(body.min_players) || 2);
        const maxP = Math.max(minP, Number(body.max_players) || 4);
        const durText = String(body.duration_text || '60-120分钟').trim();
        const lockH = body.lock_hours ? Math.max(1, Number(body.lock_hours)) : parseLockHours(durText, category);
        const status = String(body.status || '已入库').trim();
        const isAvail = body.is_available !== undefined ? (body.is_available ? 1 : 0) : (status.includes('已入库') ? 1 : 0);
        const stock = Math.max(1, Number(body.stock_count) || 1);

        let coverUrl = String(body.cover_url || '').trim();
        if (coverUrl.startsWith('http')) {
          coverUrl = (await cacheRemoteImage(coverUrl, name)) || '';
        }
        if (!coverUrl) {
          coverUrl = await ensureGameCover(name, category);
        }

        try {
          const info = db.prepare(`
            INSERT INTO games (name, category, sub_category, min_players, max_players, duration_text, lock_hours, tagline, source_type, holder, status, is_available, stock_count, cover_url, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            name, category, String(body.sub_category || category).trim(),
            minP, maxP, durText, lockH,
            String(body.tagline || '').trim(),
            String(body.source_type || '社内采购').trim(),
            String(body.holder || '').trim(),
            status, isAvail, stock, coverUrl,
            String(body.notes || '').trim()
          );
          broadcastEvent('catalog_updated', {});
          return sendJson(req, res, 201, { ok: true, id: Number(info.lastInsertRowid) });
        } catch (e) {
          if (String(e.message).includes('UNIQUE')) {
            return sendJson(req, res, 400, { error: `桌游《${name}》已在库中，请直接编辑` });
          }
          throw e;
        }
      }

      const adminGameMatch = pathname.match(/^\/api\/admin\/games\/(\d+)$/);
      if (adminGameMatch && req.method === 'PUT') {
        const id = Number(adminGameMatch[1]);
        const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
        if (!existing) return sendJson(req, res, 404, { error: '桌游不存在' });
        const body = await readJsonBody(req);

        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        const category = body.category !== undefined ? String(body.category).trim() : existing.category;
        const minP = body.min_players !== undefined ? Math.max(2, Number(body.min_players) || 2) : existing.min_players;
        const maxP = body.max_players !== undefined ? Math.max(minP, Number(body.max_players) || minP) : existing.max_players;
        const durText = body.duration_text !== undefined ? String(body.duration_text).trim() : existing.duration_text;
        const lockH = body.lock_hours !== undefined ? Math.max(1, Number(body.lock_hours) || 1) : existing.lock_hours;
        const status = body.status !== undefined ? String(body.status).trim() : existing.status;
        const isAvail = body.is_available !== undefined ? (body.is_available ? 1 : 0) : existing.is_available;
        const stock = body.stock_count !== undefined ? Math.max(0, Number(body.stock_count)) : existing.stock_count;
        const holder = body.holder !== undefined ? String(body.holder).trim() : existing.holder;
        const tagline = body.tagline !== undefined ? String(body.tagline).trim() : (existing.tagline || '');
        const notes = body.notes !== undefined ? String(body.notes).trim() : existing.notes;

        let coverUrl = body.cover_url !== undefined ? String(body.cover_url).trim() : existing.cover_url;
        if (coverUrl.startsWith('http')) {
          coverUrl = (await cacheRemoteImage(coverUrl, name)) || existing.cover_url;
        }

        db.prepare(`
          UPDATE games
          SET name = ?, category = ?, min_players = ?, max_players = ?, duration_text = ?,
              lock_hours = ?, tagline = ?, holder = ?, status = ?, is_available = ?, stock_count = ?, cover_url = ?, notes = ?
          WHERE id = ?
        `).run(name, category, minP, maxP, durText, lockH, tagline, holder, status, isAvail, stock, coverUrl, notes, id);

        broadcastEvent('catalog_updated', {});
        return sendJson(req, res, 200, { ok: true });
      }

      if (adminGameMatch && req.method === 'DELETE') {
        const id = Number(adminGameMatch[1]);
        db.prepare('DELETE FROM games WHERE id = ?').run(id);
        broadcastEvent('catalog_updated', {});
        return sendJson(req, res, 200, { ok: true });
      }

      // Admin Self-Update Hotpatch (Zero-DB-Touch Code & Static Bundle Update)
      if (req.method === 'POST' && pathname === '/api/admin/self-update') {
        const expectedSha = String(req.headers['x-sha256'] || '').trim().toLowerCase();
        if (!expectedSha || expectedSha.length !== 64) {
          return sendJson(req, res, 400, { error: 'Missing X-SHA256 header' });
        }
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
          total += chunk.length;
          if (total > 20 * 1024 * 1024) {
            return sendJson(req, res, 413, { error: 'Bundle too large' });
          }
          chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
        if (actualSha !== expectedSha) {
          return sendJson(req, res, 400, { error: `SHA256 mismatch: got ${actualSha}` });
        }
        const { execFileSync } = await import('node:child_process');
        const os = await import('node:os');
        const appRoot = path.resolve(__dirname, '..');
        const tmpZip = path.join(os.default.tmpdir(), `bgh_hotpatch_${Date.now()}.zip`);
        fs.writeFileSync(tmpZip, buf);
        fs.rmSync(DIST_DIR, { recursive: true, force: true });
        execFileSync('tar.exe', ['-xf', tmpZip, '-C', appRoot]);
        try { fs.unlinkSync(tmpZip); } catch {}
        sendJson(req, res, 200, { ok: true, updatedBytes: buf.length });
        setTimeout(() => process.exit(0), 250);
        return;
      }

      // Admin Excel Export
      if (req.method === 'GET' && pathname === '/api/admin/export-xlsx') {
        const mode = urlObj.searchParams.get('mode') === 'full' ? 'full' : 'submit';
        const members = db.prepare('SELECT id, name, class_name, role, preferred_category, notes FROM members ORDER BY id ASC').all();
        const games = db.prepare('SELECT * FROM games ORDER BY is_available DESC, COALESCE(seq, 9999) ASC, id ASC').all();
        const xlsxBuf = exportExcelBuffer({ members, games, mode });
        const dateTag = formatDateYMD(getBeijingNow());
        const fileName = mode === 'full'
          ? `桌游社成员花名册与物资表_${dateTag}.xlsx`
          : `国培桌游社成员花名册（上交版）_${dateTag}.xlsx`;
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          'Cache-Control': 'no-store'
        });
        res.end(xlsxBuf);
        return;
      }

      // Admin Excel Import
      if (req.method === 'POST' && pathname === '/api/admin/import-xlsx') {
        const body = await readJsonBody(req);
        if (!body.base64) return sendJson(req, res, 400, { error: '未收到 Excel 文件内容' });
        const buf = Buffer.from(body.base64, 'base64');
        const mode = body.mode === 'replace' ? 'replace' : 'merge';
        const parsed = parseExcelBuffer(buf);
        if (parsed.members.length === 0 && parsed.games.length === 0) {
          return sendJson(req, res, 400, { error: '未能从表格中识别出成员花名册或物资表，请检查表头格式' });
        }
        importParsedData(parsed, mode);
        refreshMissingCoversAsync().then(() => broadcastEvent('catalog_updated', {})).catch(() => {});
        broadcastEvent('catalog_updated', {});
        return sendJson(req, res, 200, {
          ok: true,
          membersImported: parsed.members.length,
          gamesImported: parsed.games.length
        });
      }

      // Admin Table Full Control
      const adminTableMatch = pathname.match(/^\/api\/admin\/tables\/(\d+)\/action$/);
      if (adminTableMatch && req.method === 'POST') {
        const tableId = Number(adminTableMatch[1]);
        const table = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(tableId);
        if (!table) return sendJson(req, res, 404, { error: '牌桌不存在' });
        const body = await readJsonBody(req);
        const act = String(body.action || '');

        if (act === 'delete') {
          db.prepare('DELETE FROM tables_room WHERE id = ?').run(tableId);
        } else if (act === 'unlock' || act === 'reopen') {
          db.prepare("UPDATE tables_room SET status = 'open', close_reason = '' WHERE id = ?").run(tableId);
        } else if (act === 'lock') {
          db.prepare("UPDATE tables_room SET status = 'locked' WHERE id = ?").run(tableId);
        } else if (act === 'close') {
          db.prepare("UPDATE tables_room SET status = 'closed', close_reason = ? WHERE id = ?")
            .run(String(body.reason || '社长手动关闭'), tableId);
        } else if (act === 'remove_player') {
          const mid = Number(body.memberId);
          db.prepare('DELETE FROM table_players WHERE table_id = ? AND member_id = ?').run(tableId, mid);
          if (table.special_role_member_id === mid && table.special_role_seated === 1) {
            db.prepare("UPDATE tables_room SET special_role_member_id = NULL, special_role_name = '', special_role_class = '', special_role_seated = 0 WHERE id = ?").run(tableId);
          }
          // If mahjong table was locked and now <4 players, optionally unlock so substitute can join!
          if (table.status === 'locked') {
            db.prepare("UPDATE tables_room SET status = 'open' WHERE id = ?").run(tableId);
          }
        } else if (act === 'add_player') {
          const mem = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(body.memberId));
          if (!mem) return sendJson(req, res, 400, { error: '成员不存在' });
          db.prepare(`
            INSERT OR IGNORE INTO table_players (table_id, member_id, member_name, member_class, joined_at)
            VALUES (?, ?, ?, ?, ?)
          `).run(tableId, mem.id, mem.name, mem.class_name, new Date().toISOString());
        } else if (act === 'clear_special_role') {
          db.prepare("UPDATE tables_room SET special_role_member_id = NULL, special_role_name = '', special_role_class = '', special_role_seated = 0 WHERE id = ?").run(tableId);
        } else if (act === 'update') {
          const startH = body.start_hour !== undefined ? Number(body.start_hour) : table.start_hour;
          const lockH = body.lock_hours !== undefined ? Math.max(1, Number(body.lock_hours)) : table.lock_hours;
          const maxP = body.max_players !== undefined ? Math.max(2, Number(body.max_players)) : table.max_players;
          const gSrc = body.game_source || table.game_source;
          const notes = body.notes !== undefined ? String(body.notes) : table.notes;
          const playDate = body.play_date || table.play_date;
          db.prepare(`
            UPDATE tables_room
            SET play_date = ?, week_key = ?, start_hour = ?, end_hour = ?, lock_hours = ?, max_players = ?, game_source = ?, notes = ?
            WHERE id = ?
          `).run(playDate, getMondayOfDate(playDate), startH, startH + lockH, lockH, maxP, gSrc, notes, tableId);
        }

        broadcastEvent('tables_updated', { weekKey: table.week_key });
        return sendJson(req, res, 200, { ok: true });
      }

      const adminPinMatch = pathname.match(/^\/api\/admin\/forum\/posts\/(\d+)\/pin$/);
      if (adminPinMatch && req.method === 'POST') {
        const postId = Number(adminPinMatch[1]);
        const post = db.prepare('SELECT id, is_pinned FROM forum_posts WHERE id = ?').get(postId);
        if (!post) return sendJson(req, res, 404, { error: '帖子不存在' });
        const nextPin = post.is_pinned ? 0 : 1;
        db.prepare('UPDATE forum_posts SET is_pinned = ? WHERE id = ?').run(nextPin, postId);
        broadcastEvent('forum_updated', { postId });
        return sendJson(req, res, 200, { ok: true, isPinned: Boolean(nextPin) });
      }
    }

    // ================= FORUM ROUTES =================
    if (req.method === 'GET' && pathname === '/api/forum') {
      const sort = urlObj.searchParams.get('sort') === 'created' ? 'created' : 'reply';
      const orderSql = sort === 'created'
        ? 'ORDER BY is_pinned DESC, created_at DESC, id DESC'
        : 'ORDER BY is_pinned DESC, last_activity_at DESC, id DESC';

      const posts = db.prepare(`SELECT * FROM forum_posts ${orderSql} LIMIT 120`).all();
      if (posts.length === 0) {
        return sendJson(req, res, 200, { sort, posts: [] });
      }
      const ids = posts.map(p => p.id);
      const placeholders = ids.map(() => '?').join(',');
      const replies = db.prepare(`
        SELECT * FROM forum_replies
        WHERE post_id IN (${placeholders})
        ORDER BY id ASC
      `).all(...ids);

      const rMap = new Map();
      for (const p of posts) rMap.set(p.id, []);
      for (const r of replies) {
        if (rMap.has(r.post_id)) rMap.get(r.post_id).push(r);
      }
      const hydrated = posts.map(p => ({
        ...p,
        replies: rMap.get(p.id) || []
      }));
      return sendJson(req, res, 200, { sort, posts: hydrated });
    }

    if (req.method === 'POST' && pathname === '/api/forum/posts') {
      const body = await readJsonBody(req);
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(body.memberId));
      if (!member) return sendJson(req, res, 400, { error: '请先在右上角选择身份登录后再发帖' });

      const tag = String(body.tag || '闲聊水贴').trim().slice(0, 16) || '闲聊水贴';
      const title = String(body.title || '').trim().slice(0, 80);
      const content = String(body.content || '').trim().slice(0, 3000);
      if (!title) return sendJson(req, res, 400, { error: '请输入帖子标题' });
      if (!content) return sendJson(req, res, 400, { error: '请输入帖子内容' });

      let imageUrl = '';
      if (body.imageBase64 && typeof body.imageBase64 === 'string') {
        const cleanB64 = body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
        const imgBuf = Buffer.from(cleanB64, 'base64');
        if (imgBuf.length > 0 && imgBuf.length <= 2.5 * 1024 * 1024) {
          const fname = `forum_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.jpg`;
          fs.writeFileSync(path.join(COVERS_DIR, fname), imgBuf);
          imageUrl = `/covers/${fname}`;
        }
      }

      const nowIso = new Date().toISOString();
      const info = db.prepare(`
        INSERT INTO forum_posts (
          tag, title, content, image_url,
          author_member_id, author_name, author_class, author_role,
          is_pinned, reply_count, last_reply_author, created_at, last_activity_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '', ?, ?)
      `).run(
        tag, title, content, imageUrl,
        member.id, member.name, member.class_name, member.role || '普通成员',
        nowIso, nowIso
      );

      broadcastEvent('forum_updated', { postId: Number(info.lastInsertRowid) });
      return sendJson(req, res, 201, { ok: true, postId: Number(info.lastInsertRowid) });
    }

    const replyPostMatch = pathname.match(/^\/api\/forum\/posts\/(\d+)\/replies$/);
    if (req.method === 'POST' && replyPostMatch) {
      const postId = Number(replyPostMatch[1]);
      const body = await readJsonBody(req);
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(body.memberId));
      if (!member) return sendJson(req, res, 400, { error: '请先在右上角登录后再回帖' });

      const post = db.prepare('SELECT id FROM forum_posts WHERE id = ?').get(postId);
      if (!post) return sendJson(req, res, 404, { error: '原帖不存在或已被删除' });

      const content = String(body.content || '').trim().slice(0, 1500);
      if (!content) return sendJson(req, res, 400, { error: '回复内容不能为空' });
      const replyToName = String(body.replyToName || '').trim().slice(0, 30);
      const nowIso = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`
          INSERT INTO forum_replies (post_id, author_member_id, author_name, author_class, author_role, reply_to_name, content, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(postId, member.id, member.name, member.class_name, member.role || '普通成员', replyToName, content, nowIso);

        const countRow = db.prepare('SELECT COUNT(*) AS c FROM forum_replies WHERE post_id = ?').get(postId);
        db.prepare(`
          UPDATE forum_posts
          SET reply_count = ?, last_reply_author = ?, last_activity_at = ?
          WHERE id = ?
        `).run(countRow.c, member.name, nowIso, postId);
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }

      broadcastEvent('forum_updated', { postId });
      return sendJson(req, res, 201, { ok: true });
    }

    const delPostMatch = pathname.match(/^\/api\/forum\/posts\/(\d+)$/);
    if (req.method === 'DELETE' && delPostMatch) {
      const postId = Number(delPostMatch[1]);
      const post = db.prepare('SELECT * FROM forum_posts WHERE id = ?').get(postId);
      if (!post) return sendJson(req, res, 404, { error: '帖子不存在' });

      const isAdmin = verifyAdminReq(req);
      const body = await readJsonBody(req).catch(() => ({}));
      if (!isAdmin && Number(body.memberId) !== post.author_member_id) {
        return sendJson(req, res, 403, { error: '仅发帖人本人或社长可删除该帖' });
      }
      db.prepare('DELETE FROM forum_posts WHERE id = ?').run(postId);
      broadcastEvent('forum_updated', { postId });
      return sendJson(req, res, 200, { ok: true });
    }

    const delReplyMatch = pathname.match(/^\/api\/forum\/replies\/(\d+)$/);
    if (req.method === 'DELETE' && delReplyMatch) {
      const replyId = Number(delReplyMatch[1]);
      const reply = db.prepare('SELECT * FROM forum_replies WHERE id = ?').get(replyId);
      if (!reply) return sendJson(req, res, 404, { error: '回复不存在' });

      const isAdmin = verifyAdminReq(req);
      const body = await readJsonBody(req).catch(() => ({}));
      if (!isAdmin && Number(body.memberId) !== reply.author_member_id) {
        return sendJson(req, res, 403, { error: '仅回复人本人或社长可删除该回复' });
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM forum_replies WHERE id = ?').run(replyId);
        const parent = db.prepare('SELECT * FROM forum_posts WHERE id = ?').get(reply.post_id);
        if (parent) {
          const latest = db.prepare('SELECT * FROM forum_replies WHERE post_id = ? ORDER BY id DESC LIMIT 1').get(parent.id);
          const cnt = db.prepare('SELECT COUNT(*) AS c FROM forum_replies WHERE post_id = ?').get(parent.id).c;
          db.prepare(`
            UPDATE forum_posts
            SET reply_count = ?, last_reply_author = ?, last_activity_at = ?
            WHERE id = ?
          `).run(
            cnt,
            latest ? latest.author_name : '',
            latest ? latest.created_at : parent.created_at,
            parent.id
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }

      broadcastEvent('forum_updated', { postId: reply.post_id });
      return sendJson(req, res, 200, { ok: true });
    }

    // Serve Vite Built Frontend (SPA) with dynamic OpenGraph meta when ?table=<id> is shared
    if (req.method === 'GET' || req.method === 'HEAD') {
      const sharedTableId = pathname === '/' ? Number(urlObj.searchParams.get('table') || 0) : 0;
      if (req.method === 'GET' && sharedTableId > 0) {
        const indexHtmlPath = path.join(DIST_DIR, 'index.html');
        const tRow = db.prepare('SELECT * FROM tables_room WHERE id = ?').get(sharedTableId);
        if (tRow && fs.existsSync(indexHtmlPath)) {
          const pCnt = db.prepare('SELECT COUNT(*) AS c FROM table_players WHERE table_id = ?').get(sharedTableId).c;
          const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const [yy, mm, dd] = String(tRow.play_date || '').split('-').map(Number);
          const wkNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
          const dateBadge = (yy && mm && dd)
            ? `${wkNames[new Date(yy, mm - 1, dd).getDay()]} (${mm}.${String(dd).padStart(2, '0')})`
            : String(tRow.play_date || '').slice(5);
          const hostOrigin = `http://${req.headers.host || '60.205.226.128:8088'}`;
          const srcLabel = tRow.game_source === '自备' && tRow.source_provider
            ? `自备(${tRow.source_provider})`
            : tRow.game_source;
          const ogTitle = esc(`【${dateBadge} ${getRowStartLabel(tRow)} · ${pCnt}/${tRow.max_players}】${tRow.game_name}`);
          const descParts = [];
          if (tRow.tagline) descParts.push(tRow.tagline);
          descParts.push(`人数 ${pCnt}/${tRow.max_players} · ${srcLabel} · 桌主 ${tRow.creator_name}`);
          if (tRow.notes) descParts.push(tRow.notes);
          const ogDesc = esc(descParts.join(' ｜ '));
          const verTag = encodeURIComponent(urlObj.searchParams.get('v') || '2');
          const rawCover = tRow.cover_url || '/covers/cat_euro.jpg';
          const baseImgUrl = rawCover.startsWith('http') ? rawCover : `${hostOrigin}${rawCover}`;
          const ogImg = esc(baseImgUrl.includes('?') ? `${baseImgUrl}&v=${verTag}` : `${baseImgUrl}?v=${verTag}`);
          const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8')
            .replace(/<title>[\s\S]*?<\/title>/i, `<title>${ogTitle}</title>`)
            .replace(
              '</head>',
              `  <meta name="description" content="${ogDesc}" />\n  <meta itemprop="name" content="${ogTitle}" />\n  <meta itemprop="description" content="${ogDesc}" />\n  <meta itemprop="image" content="${ogImg}" />\n  <meta property="og:type" content="website" />\n  <meta property="og:title" content="${ogTitle}" />\n  <meta property="og:description" content="${ogDesc}" />\n  <meta property="og:image" content="${ogImg}" />\n  <meta property="og:image:width" content="480" />\n  <meta property="og:image:height" content="480" />\n</head>`
            )
            .replace(
              '<body',
              `<body`
            )
            .replace(
              /(<body[^>]*>)/i,
              `$1\n  <div id="wx-share-primary-thumb" style="position:fixed;left:0;top:0;width:320px;height:320px;opacity:0.01;overflow:hidden;pointer-events:none;z-index:-1;"><img src="${ogImg}" width="320" height="320" decoding="sync" loading="eager" style="display:block;width:320px;height:320px;" alt="" /></div>`
            );
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate' });
          res.end(rawHtml);
          return;
        }
      }

      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      const targetPath = path.resolve(DIST_DIR, rel);
      if (targetPath.startsWith(DIST_DIR) && serveStaticFile(req, res, targetPath)) {
        return;
      }
      const indexHtml = path.join(DIST_DIR, 'index.html');
      if (serveStaticFile(req, res, indexHtml, 'no-cache')) {
        return;
      }
    }

    sendJson(req, res, 404, { error: 'Not Found' });
  } catch (err) {
    console.error('[Server Error]', err);
    sendJson(req, res, 500, { error: err.message || '服务器内部错误' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[BoardGame Hub] Running at http://0.0.0.0:${PORT}`);
});
