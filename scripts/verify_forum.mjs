import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('c:/Users/12584/Desktop/国培/桌游社/boardgame-hub');
const DB_FILE = path.join(ROOT, 'data/boardgame_hub.sqlite');
for (const ext of ['', '-wal', '-shm']) {
  if (fs.existsSync(DB_FILE + ext)) fs.unlinkSync(DB_FILE + ext);
}

const proc = spawn(process.execPath, ['server/index.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: '18089' },
  stdio: ['ignore', 'pipe', 'pipe']
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Server start timeout')), 8000);
  proc.stdout.on('data', d => {
    if (d.toString().includes('Running at')) {
      clearTimeout(timer);
      resolve();
    }
  });
});

const base = 'http://127.0.0.1:18089';
async function req(p, method = 'GET', body, headers = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: r.status, data: await r.json() };
}

try {
  const boot = await req('/api/bootstrap');
  const [u1, u2] = boot.data.members;

  // 1. Unlogged-in guest cannot post
  const guestPost = await req('/api/forum/posts', 'POST', { title: 'x', content: 'y' });
  assert.equal(guestPost.status, 400);

  // 2. Create Post 1, wait 40ms, Create Post 2
  const p1 = await req('/api/forum/posts', 'POST', {
    memberId: u1.id,
    tag: '约局捞人',
    title: '第一帖：周五求开方舟',
    content: '有想学的同学吗？'
  });
  assert.equal(p1.status, 201);
  await new Promise(r => setTimeout(r, 40));

  const p2 = await req('/api/forum/posts', 'POST', {
    memberId: u2.id,
    tag: '桌游安利',
    title: '第二帖：安利自然和弦',
    content: '颜值超高！'
  });
  assert.equal(p2.status, 201);

  const initList = await req('/api/forum');
  assert.equal(initList.data.sort, 'reply');
  assert.deepEqual(initList.data.posts.map(p => p.id), [p2.data.postId, p1.data.postId]);

  // 3. Reply to Post 1 -> Post 1 must jump to top under default 'reply' sort, while 'created' sort keeps Post 2 first!
  await new Promise(r => setTimeout(r, 40));
  const rep = await req(`/api/forum/posts/${p1.data.postId}/replies`, 'POST', {
    memberId: u2.id,
    content: '我报名！算我一个！'
  });
  assert.equal(rep.status, 201);

  const byReply = await req('/api/forum'); // default sort=reply
  assert.deepEqual(byReply.data.posts.map(p => p.id), [p1.data.postId, p2.data.postId], 'Latest reply post must be first by default');

  const byCreated = await req('/api/forum?sort=created');
  assert.deepEqual(byCreated.data.posts.map(p => p.id), [p2.data.postId, p1.data.postId], 'Latest created post must be first when sort=created');

  // 4. Delete reply -> Post 1 drops back below Post 2
  const replyId = byReply.data.posts[0].replies[0].id;
  await req(`/api/forum/replies/${replyId}`, 'DELETE', { memberId: u2.id });
  const afterDel = await req('/api/forum');
  assert.deepEqual(afterDel.data.posts.map(p => p.id), [p2.data.postId, p1.data.postId]);

  // 5. Admin pin Post 1 -> floats above Post 2 in both modes
  const adm = await req('/api/admin/login', 'POST', { password: '888888' });
  await req(`/api/admin/forum/posts/${p1.data.postId}/pin`, 'POST', {}, { 'X-Admin-Token': adm.data.token });
  const pinnedCreated = await req('/api/forum?sort=created');
  assert.deepEqual(pinnedCreated.data.posts.map(p => p.id), [p1.data.postId, p2.data.postId]);

  console.log('✓ Forum E2E tests passed (default latest-reply sort, latest-created sort, reply deletion recalculation, admin pin)!');
} finally {
  proc.kill();
  await new Promise(r => setTimeout(r, 400));
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(DB_FILE + ext)) fs.unlinkSync(DB_FILE + ext);
  }
}
