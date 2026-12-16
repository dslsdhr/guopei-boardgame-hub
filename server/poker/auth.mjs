import { randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { requirePoker as check } from './pots.mjs';
import { transaction } from './store.mjs';

const lifetime = 30 * 86400;
const salt = () => randomBytes(16).toString('hex');
const derive = (password, saltVal) => new Promise((resolve, reject) =>
  scrypt(password, saltVal, 64, (err, key) => (err ? reject(err) : resolve(key)))
);
const setting = (db, key) => db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value;
const hashKey = 'poker_password_hash';

export function ensurePokerDefaults(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)');
  insert.run('poker_enabled', '1');
  if (!setting(db, hashKey)) {
    const s = salt();
    insert.run(hashKey, s + ':' + scryptSync('poker500', s, 64).toString('hex'));
  }
}

export const enabled = db => setting(db, 'poker_enabled') === '1';
const digest = token => createHash('sha256').update(token).digest('hex');

export function accessKey(req) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)poker_access=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token && digest(token);
}

export function authenticate(db, req) {
  const key = accessKey(req);
  return key && enabled(db) && db.prepare(
    'SELECT display_name AS name, expires_at AS expiry FROM poker_access WHERE token_hash=? AND expires_at>?'
  ).get(key, Date.now());
}

function setCookie(req, res, token) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto']?.split(',')[0].trim().toLowerCase() === 'https';
  res.setHeader(
    'Set-Cookie',
    'poker_access=' + token + '; Path=/api/poker; HttpOnly; SameSite=Lax; Max-Age=' +
      (token ? lifetime : 0) + (secure ? '; Secure' : '')
  );
}

export function logout(db, req, res) {
  db.prepare('DELETE FROM poker_access WHERE token_hash=?').run(accessKey(req) || '');
  setCookie(req, res, '');
}

// 预占尝试次数，避免并发校验绕过限速。仅信任直接连接地址。
const limits = new Map();
export async function login(db, req, res, { password, displayName }) {
  check(enabled(db), '筹码台暂未启用', 403);
  const rawName = typeof displayName === 'string' ? displayName.trim() : '';
  const name = rawName ? rawName.slice(0, 32) : '社团成员';
  check(typeof password === 'string' && password.length <= 128, '密码格式错误');
  const ip = req.socket.remoteAddress;
  const now = Date.now();
  for (const [key, entry] of limits) if (entry.until <= now) limits.delete(key);
  const limit = limits.get(ip) || { count: 0, until: now + 60000 };
  check(limit.count < 5, '尝试次数过多，请一分钟后再试', 429);
  limit.count++;
  limits.set(ip, limit);
  const stored = setting(db, hashKey);
  const [s, hash] = stored.split(':');
  const key = await derive(password, s);
  check(
    timingSafeEqual(key, Buffer.from(hash, 'hex')) && enabled(db) && stored === setting(db, hashKey),
    '工具密码不正确',
    401
  );
  limits.delete(ip);
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM poker_access WHERE expires_at<=? OR token_hash=?').run(now, accessKey(req) || '');
  db.prepare('INSERT INTO poker_access VALUES(?,?,?)').run(digest(token), name, now + lifetime * 1000);
  setCookie(req, res, token);
  return { enabled: true, authenticated: true, sessionDisplayName: name };
}

export async function updateAccess(db, { enabled: active, newPassword }, verify) {
  check(active === undefined || typeof active === 'boolean', '开关无效');
  check(active !== undefined || newPassword !== undefined, '未指定设置');
  let hash;
  if (newPassword !== undefined) {
    check(typeof newPassword === 'string' && newPassword.trim() && newPassword.length <= 128, '请输入有效的新密码');
    const s = salt();
    hash = s + ':' + (await derive(newPassword, s)).toString('hex');
  }
  check(verify(), '管理会话已失效', 401);
  const revoke = Boolean(hash) || active === false;
  transaction(db, () => {
    const update = db.prepare('UPDATE settings SET value=? WHERE key=?');
    if (hash) update.run(hash, hashKey);
    if (active !== undefined) update.run(active ? '1' : '0', 'poker_enabled');
    if (revoke) db.exec('DELETE FROM poker_access');
  });
  if (hash) limits.clear();
  return revoke;
}
