import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Load local gitignored .env.local if present
const envLocalPath = path.join(ROOT, '.env.local');
if (fs.existsSync(envLocalPath)) {
  for (const line of fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

const SERVER_BASE = process.env.SERVER_BASE || 'http://60.205.226.128:8088';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '888888';

// 1. Package server/ + dist/ (never include .sqlite!)
const stage = path.join(os.tmpdir(), `bgh_stage_${Date.now()}`);
const zipPath = path.join(os.tmpdir(), `bgh_patch_${Date.now()}.zip`);
fs.mkdirSync(stage, { recursive: true });
fs.cpSync(path.join(ROOT, 'server'), path.join(stage, 'server'), { recursive: true });
fs.cpSync(path.join(ROOT, 'dist'), path.join(stage, 'dist'), { recursive: true });
execFileSync('tar.exe', ['-a', '-c', '-f', zipPath, '-C', stage, '.']);
fs.rmSync(stage, { recursive: true, force: true });

const buf = fs.readFileSync(zipPath);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
console.log(`[1] Built patch zip: ${buf.length} bytes (SHA256: ${sha256})`);

// 2. Obtain admin token
const loginRes = await fetch(`${SERVER_BASE}/api/admin/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: ADMIN_PASSWORD })
});
const loginData = await loginRes.json();
if (!loginRes.ok || !loginData.token) {
  fs.unlinkSync(zipPath);
  throw new Error(`Admin login failed: ${JSON.stringify(loginData)}`);
}

// 3. Upload via /api/admin/self-update
const upRes = await fetch(`${SERVER_BASE}/api/admin/self-update`, {
  method: 'POST',
  headers: {
    'X-Admin-Token': loginData.token,
    'X-SHA256': sha256,
    'Content-Type': 'application/octet-stream'
  },
  body: buf
});
const upData = await upRes.json();
fs.unlinkSync(zipPath);
console.log('[2] Self-update response:', upData);
if (!upRes.ok || !upData.ok) {
  throw new Error(`Self-update failed: ${JSON.stringify(upData)}`);
}

// 4. Wait ~3s for run_forever.ps1 to respawn node.exe and verify /api/bootstrap
for (let i = 0; i < 12; i++) {
  await new Promise(r => setTimeout(r, 800));
  try {
    const ver = await fetch(`${SERVER_BASE}/api/bootstrap`);
    if (ver.ok) {
      const b = await ver.json();
      console.log('[3] Server respawned and healthy:', {
        members: b.members.length,
        games: b.games.length,
        tablesOrder: b.tables.map(t => `${t.play_date} ${t.start_hour}:00 ${t.game_name} [ended=${t.is_ended}]`)
      });
      process.exit(0);
    }
  } catch {}
}
throw new Error('Server did not come back within timeout');
