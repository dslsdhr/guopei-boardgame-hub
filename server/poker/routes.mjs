import { authenticate, accessKey, enabled, login, logout, updateAccess } from './auth.mjs';
import { submitAction, history, readRoom } from './store.mjs';
import { requirePoker as check } from './pots.mjs';

const clients = new Map();
const versionOf = db => db.prepare('SELECT version FROM poker_room WHERE id=1').get().version;
const event = version => 'data: ' + JSON.stringify({ version }) + '\n\n';

function disconnect(db, key) {
  for (const [res,client] of clients) {
    if (client.db === db && (!key || client.key === key)) res.end();
  }
}

function publish(db, result) {
  if (result.duplicate) return;
  for (const [res,client] of clients) {
    if (client.db !== db || res.writableEnded) continue;
    if (client.expiry <= Date.now()) res.end();
    else res.write(event(result.version));
  }
}

function subscribe(db,req,res,user) {
  res.writeHead(200, {
    'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-store, no-transform',
    'Connection':'keep-alive', 'X-Accel-Buffering':'no'
  });
  clients.set(res,{ db, key:accessKey(req), expiry:user.expiry });
  res.write(event(versionOf(db)));
  const timer = setInterval(() => {
    if (!authenticate(db,req)) res.end();
    else res.write(': ping\n\n');
  },25000);
  res.on('close', () => { clearInterval(timer); clients.delete(res); });
}

async function readBody(req) {
  check(req.headers['content-type']?.split(';')[0].trim() === 'application/json','需要 JSON 请求',415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 65536,'请求过大',413);
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); }
  catch { check(false,'JSON 格式错误'); }
  check(body && typeof body === 'object' && !Array.isArray(body),'请求格式错误');
  return body;
}

export async function handlePokerRequest(req,res,db,verifyAdminReq) {
  const send = (data, status=200) => {
    res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url,'http://localhost');
    const path = url.pathname;
    const post = req.method === 'POST';
    check(post || req.method === 'GET','请求方法错误',405);
    const data = post ? await readBody(req) : null;
    if (path === '/api/admin/poker/config') {
      const verify = () => verifyAdminReq(req);
      check(verify(),'管理会话已失效',401);
      if (post && data.archive === true) {
        publish(db,submitAction(db,{ ...data, type:'archive', payload:{} },'社长后台'));
      } else if (post && await updateAccess(db,data,verify)) {
        disconnect(db);
      }
      return send({ enabled:enabled(db), version:versionOf(db) });
    }
    const user = authenticate(db,req);
    if (!post && path === '/api/poker/status') {
      return send({ enabled:enabled(db), authenticated:!!user, sessionDisplayName:user?.name || '' });
    }
    if (post && path === '/api/poker/login') {
      const result = await login(db,req,res,data);
      if (accessKey(req)) disconnect(db,accessKey(req));
      return send(result);
    }
    if (post && path === '/api/poker/logout') {
      logout(db,req,res);
      if (accessKey(req)) disconnect(db,accessKey(req));
      return send({ ok:true });
    }
    check(user,'请重新输入筹码台密码',401);
    if (!post && path === '/api/poker/state') return send(readRoom(db));
    if (!post && path === '/api/poker/events') return subscribe(db,req,res,user);
    if (!post && path === '/api/poker/history') {
      const before = Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER);
      check(Number.isSafeInteger(before),'无效版本号');
      return send(history(db,before));
    }
    if (post && path === '/api/poker/action') {
      const result = submitAction(db,data,user.name);
      publish(db,result);
      return send(readRoom(db));
    }
    send({error:'未找到接口'},404);
  } catch (err) {
    if (!err.status) console.error('[poker]',err);
    send({ error:err.status ? err.message : '筹码台暂时不可用' },err.status || 500);
  }
}
