import zlib from 'node:zlib';
import {
  listBanks,
  getBankFull,
  buildPracticePaper,
  createBank,
  updateBank,
  setBankStatus,
  deleteBank,
  listMatchHistory
} from './store.mjs';
import { liveQuizEngine } from './liveEngine.mjs';

function sendJson(req, res, statusCode, data) {
  const raw = Buffer.from(JSON.stringify(data), 'utf8');
  const acceptEnc = req.headers['accept-encoding'] || '';
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  if (raw.length > 1024 && acceptEnc.includes('gzip')) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(statusCode, headers);
    res.end(zlib.gzipSync(raw));
  } else {
    res.writeHead(statusCode, headers);
    res.end(raw);
  }
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('请求体过大');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const txt = Buffer.concat(chunks).toString('utf8');
        resolve(txt ? JSON.parse(txt) : {});
      } catch {
        const err = new Error('JSON 格式错误');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export async function handleQuizRequest(req, res, db, verifyAdminReq) {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const isAdmin = verifyAdminReq(req);
    const playerToken = String(req.headers['x-quiz-player-token'] || urlObj.searchParams.get('playerToken') || '');

    // ===== Public / Student Endpoints (Zero Login Required!) =====
    if (req.method === 'GET' && pathname === '/api/quiz/banks') {
      return sendJson(req, res, 200, {
        isAdmin,
        banks: listBanks(db, isAdmin)
      });
    }

    const practiceMatch = pathname.match(/^\/api\/quiz\/banks\/([a-zA-Z0-9_-]+)\/practice$/);
    if (req.method === 'GET' && practiceMatch) {
      const bankId = practiceMatch[1];
      const scope = urlObj.searchParams.get('scope') || 'full';
      const shuffle = urlObj.searchParams.get('shuffle') === '1';
      const paper = buildPracticePaper(db, bankId, { scope, shuffle }, isAdmin);
      return sendJson(req, res, 200, paper);
    }

    if (req.method === 'GET' && pathname === '/api/quiz/history') {
      return sendJson(req, res, 200, { matches: listMatchHistory(db, 15) });
    }

    if (req.method === 'GET' && pathname === '/api/quiz/live/state') {
      return sendJson(req, res, 200, liveQuizEngine.getPublicState(playerToken, isAdmin));
    }

    if (req.method === 'GET' && pathname === '/api/quiz/live/events') {
      return liveQuizEngine.subscribe(req, res, { isAdmin, playerToken });
    }

    if (req.method === 'POST' && pathname === '/api/quiz/live/join') {
      const body = await readJsonBody(req, 16 * 1024);
      const resJoin = liveQuizEngine.joinPlayer({
        name: body.name,
        playerToken: body.playerToken || playerToken
      });
      return sendJson(req, res, 200, resJoin);
    }

    if (req.method === 'POST' && pathname === '/api/quiz/live/answer') {
      const body = await readJsonBody(req, 16 * 1024);
      const resAns = liveQuizEngine.submitAnswer({
        playerToken: body.playerToken || playerToken,
        questionIndex: body.questionIndex,
        choices: body.choices
      });
      return sendJson(req, res, 200, resAns);
    }

    // ===== President / Admin Endpoints =====
    if (pathname.startsWith('/api/admin/quiz/')) {
      if (!isAdmin) {
        return sendJson(req, res, 401, { error: '社长管理会话已失效，请先输入社长管理密码' });
      }

      if (req.method === 'GET' && pathname === '/api/admin/quiz/banks') {
        return sendJson(req, res, 200, { banks: listBanks(db, true) });
      }

      const bankFullMatch = pathname.match(/^\/api\/admin\/quiz\/banks\/([a-zA-Z0-9_-]+)$/);
      if (req.method === 'GET' && bankFullMatch) {
        return sendJson(req, res, 200, { bank: getBankFull(db, bankFullMatch[1]) });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/banks') {
        const body = await readJsonBody(req);
        const created = createBank(db, body);
        liveQuizEngine.broadcastEvent('banks_updated', { bankId: created.id });
        return sendJson(req, res, 201, { ok: true, bank: created });
      }

      if (req.method === 'PUT' && bankFullMatch) {
        const body = await readJsonBody(req);
        const updated = updateBank(db, bankFullMatch[1], body);
        liveQuizEngine.broadcastEvent('banks_updated', { bankId: updated.id });
        return sendJson(req, res, 200, { ok: true, bank: updated });
      }

      if (req.method === 'DELETE' && bankFullMatch) {
        const deleted = deleteBank(db, bankFullMatch[1]);
        liveQuizEngine.broadcastEvent('banks_updated', { bankId: deleted.id });
        return sendJson(req, res, 200, { ok: true, ...deleted });
      }

      const statusMatch = pathname.match(/^\/api\/admin\/quiz\/banks\/([a-zA-Z0-9_-]+)\/status$/);
      if (req.method === 'POST' && statusMatch) {
        const body = await readJsonBody(req, 16 * 1024);
        const updated = setBankStatus(db, statusMatch[1], body.status);
        liveQuizEngine.broadcastEvent('banks_updated', { bankId: updated.id, status: updated.status });
        return sendJson(req, res, 200, { ok: true, bank: updated });
      }

      // Live Exam Control
      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/open') {
        const body = await readJsonBody(req, 16 * 1024);
        const state = liveQuizEngine.openLobby(db, body);
        return sendJson(req, res, 200, { ok: true, state });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/start') {
        const state = liveQuizEngine.startMatch();
        return sendJson(req, res, 200, { ok: true, state });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/reveal') {
        const state = liveQuizEngine.revealCurrentQuestion();
        return sendJson(req, res, 200, { ok: true, state });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/next') {
        const state = liveQuizEngine.nextQuestion();
        return sendJson(req, res, 200, { ok: true, state });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/finish') {
        const body = await readJsonBody(req, 16 * 1024).catch(() => ({}));
        const result = liveQuizEngine.finishMatch(db, { unlockBank: body.unlockBank !== false });
        return sendJson(req, res, 200, { ok: true, ...result });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/kick') {
        const body = await readJsonBody(req, 16 * 1024);
        const state = liveQuizEngine.kickPlayer(body.playerId);
        return sendJson(req, res, 200, { ok: true, state });
      }

      if (req.method === 'POST' && pathname === '/api/admin/quiz/live/reset') {
        const state = liveQuizEngine.resetSession();
        return sendJson(req, res, 200, { ok: true, state });
      }
    }

    return sendJson(req, res, 404, { error: '未找到答题系统接口' });
  } catch (err) {
    if (!err.status) console.error('[quiz]', err);
    return sendJson(req, res, err.status || 500, {
      error: err.status ? err.message : '答题服务暂时不可用，请稍后重试'
    });
  }
}
