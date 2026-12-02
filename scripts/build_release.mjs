import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

// 1. Check npmmirror latest v24 win-x64.zip
const idxRes = await fetch('https://registry.npmmirror.com/-/binary/node/latest-v24.x/');
const files = await idxRes.json();
const winZip = files.find(f => f.name.endsWith('-win-x64.zip'));
console.log('Mirror Node v24 zip:', winZip?.name, winZip?.url);

// 2. Stage clean release directory
const ROOT = path.resolve('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub');
const STAGE = path.join(ROOT, 'tmp_stage');
const ZIP_OUT = path.join(ROOT, 'release.zip');

if (fs.existsSync(STAGE)) fs.rmSync(STAGE, { recursive: true, force: true });
if (fs.existsSync(ZIP_OUT)) fs.unlinkSync(ZIP_OUT);

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

copyDir(path.join(ROOT, 'server'), path.join(STAGE, 'server'));
copyDir(path.join(ROOT, 'dist'), path.join(STAGE, 'dist'));
copyDir(path.join(ROOT, 'public/covers'), path.join(STAGE, 'public/covers'));
fs.mkdirSync(path.join(STAGE, 'data'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'data/seed.xlsx'), path.join(STAGE, 'data/seed.xlsx'));
fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(STAGE, 'package.json'));

// Copy runtime packages required by 'xlsx'
const runtimePkgs = ['xlsx', 'adler-32', 'cfb', 'codepage', 'crc-32', 'ssf', 'wmf', 'word'];
for (const pkg of runtimePkgs) {
  const pSrc = path.join(ROOT, 'node_modules', pkg);
  if (fs.existsSync(pSrc)) {
    copyDir(pSrc, path.join(STAGE, 'node_modules', pkg));
  }
}

execFileSync('tar.exe', ['-a', '-c', '-f', ZIP_OUT, '-C', STAGE, '.']);
fs.rmSync(STAGE, { recursive: true, force: true });

const buf = fs.readFileSync(ZIP_OUT);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
console.log(`Built release.zip: ${(buf.length / 1024 / 1024).toFixed(2)} MB | SHA256: ${sha256}`);
