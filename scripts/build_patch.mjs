import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = 'c:/Users/12584/Desktop/国培/桌游社/boardgame-hub';
const STAGE = path.join(ROOT, 'tmp_patch');
const OUT = path.join(ROOT, 'patch.zip');
if (fs.existsSync(STAGE)) fs.rmSync(STAGE, { recursive: true, force: true });
if (fs.existsSync(OUT)) fs.unlinkSync(OUT);
fs.cpSync(path.join(ROOT, 'server'), path.join(STAGE, 'server'), { recursive: true });
fs.cpSync(path.join(ROOT, 'dist'), path.join(STAGE, 'dist'), { recursive: true });
execFileSync('tar.exe', ['-a', '-c', '-f', OUT, '-C', STAGE, '.']);
fs.rmSync(STAGE, { recursive: true, force: true });
const buf = fs.readFileSync(OUT);
console.log('patch.zip bytes:', buf.length, 'sha256:', crypto.createHash('sha256').update(buf).digest('hex'));
