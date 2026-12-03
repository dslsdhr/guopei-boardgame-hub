import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const STAGE = path.join(os.tmpdir(), 'bgh_stage_v3');
const OUT = path.join(os.tmpdir(), 'patch_v3.zip');

if (fs.existsSync(STAGE)) fs.rmSync(STAGE, { recursive: true, force: true });
if (fs.existsSync(OUT)) fs.unlinkSync(OUT);

fs.cpSync(path.join(ROOT, 'server'), path.join(STAGE, 'server'), { recursive: true });
fs.cpSync(path.join(ROOT, 'dist'), path.join(STAGE, 'dist'), { recursive: true });
const srcCovers = path.join(ROOT, 'public', 'covers');
const dstCovers = path.join(STAGE, 'public', 'covers');
fs.mkdirSync(dstCovers, { recursive: true });
for (const fname of fs.readdirSync(srcCovers)) {
  if (fname.startsWith('gstone_') || fname.startsWith('club_') || fname === 'manifest.json') {
    fs.copyFileSync(path.join(srcCovers, fname), path.join(dstCovers, fname));
  }
}
fs.mkdirSync(path.join(STAGE, 'data'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'data', 'seed.xlsx'), path.join(STAGE, 'data', 'seed.xlsx'));

execFileSync('tar.exe', ['-a', '-c', '-f', OUT, '-C', STAGE, '.']);
fs.rmSync(STAGE, { recursive: true, force: true });

const buf = fs.readFileSync(OUT);
console.log('OUT:', OUT);
console.log('BYTES:', buf.length);
console.log('SHA256:', crypto.createHash('sha256').update(buf).digest('hex'));
