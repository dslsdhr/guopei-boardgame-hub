import crypto from 'node:crypto';
import { getBankFull, selectQuestionsByScope, setBankStatus, saveMatchHistory } from './store.mjs';

const AVATAR_COLORS = [
  '#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ea580c',
  '#ca8a04', '#16a34a', '#0284c7', '#9333ea', '#e11d48',
  '#059669', '#4f46e5'
];

const ARENA_BASE_POINTS = {
  single: 1000,
  multi: 1500,
  judge: 800
};

function makeError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function sameAnswer(chosen, correct) {
  if (!Array.isArray(chosen) || chosen.length !== correct.length) return false;
  const a = [...chosen].sort();
  const b = [...correct].sort();
  return a.every((v, i) => v === b[i]);
}

/**
 * High-concurrency in-memory live quiz engine designed for 50+ simultaneous mobile players + 1 big screen.
 * - O(1) answer intake in RAM (zero SQLite lock contention during bursts)
 * - Throttled SSE progress broadcasts (max ~5 frames/sec during answer bursts)
 * - Single-serialized broadcast frames sent inline over SSE (zero thundering-herd GET fetches)
 */
export class QuizLiveEngine {
  constructor() {
    this.session = null;
    this.sseClients = new Set(); // { res, isAdmin, playerId }
    this.phaseTimer = null;
    this.progressThrottleTimer = null;
    this.progressDirty = false;
    this.pingInterval = setInterval(() => {
      for (const client of this.sseClients) {
        if (client.res.writableEnded) {
          this.sseClients.delete(client);
          continue;
        }
        try { client.res.write(': ping\n\n'); }
        catch { this.sseClients.delete(client); }
      }
    }, 25000);
    this.pingInterval.unref?.();
  }

  clearTimers() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.progressDirty = false;
  }

  subscribe(req, res, { isAdmin = false, playerToken = '' } = {}) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    const player = this.findPlayerByToken(playerToken);
    const client = { res, isAdmin: Boolean(isAdmin), playerId: player?.id || '' };
    this.sseClients.add(client);

    // Immediately send current snapshot inline
    const snapshot = this.getPublicState(playerToken, isAdmin);
    res.write(`event: state\ndata: ${JSON.stringify(snapshot)}\n\n`);

    req.on('close', () => {
      this.sseClients.delete(client);
    });
  }

  broadcastEvent(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.sseClients) {
      if (client.res.writableEnded) {
        this.sseClients.delete(client);
        continue;
      }
      try {
        client.res.write(frame);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  broadcastFullState() {
    // Serialize public state ONCE for all clients (personalized fields are indexed by playerId in scoreMap!)
    const baseState = this.getPublicState('', false);
    const frame = `event: state\ndata: ${JSON.stringify(baseState)}\n\n`;
    for (const client of this.sseClients) {
      if (client.res.writableEnded) {
        this.sseClients.delete(client);
        continue;
      }
      try {
        client.res.write(frame);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  scheduleProgressBroadcast() {
    this.progressDirty = true;
    if (this.progressThrottleTimer) return;
    this.progressThrottleTimer = setTimeout(() => {
      this.progressThrottleTimer = null;
      if (!this.progressDirty || !this.session) return;
      this.progressDirty = false;
      const s = this.session;
      if (s.phase === 'question') {
        const currentAnswers = s.answersByQ[s.currentIndex];
        this.broadcastEvent('progress', {
          matchId: s.matchId,
          phase: s.phase,
          currentIndex: s.currentIndex,
          answeredCount: currentAnswers ? currentAnswers.size : 0,
          playerCount: s.players.size,
          serverNowMs: Date.now()
        });
      } else if (s.phase === 'lobby') {
        this.broadcastEvent('lobby_players', {
          matchId: s.matchId,
          playerCount: s.players.size,
          players: this.getLobbyPlayersList()
        });
      }
    }, 180);
    this.progressThrottleTimer.unref?.();
  }

  findPlayerByToken(token) {
    if (!token || !this.session) return null;
    const pid = this.session.tokenToId.get(String(token));
    return pid ? this.session.players.get(pid) || null : null;
  }

  getLobbyPlayersList() {
    if (!this.session) return [];
    return [...this.session.players.values()].map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      joinedAt: p.joinedAt
    }));
  }

  computeLeaderboard() {
    if (!this.session) return { top10: [], allRanked: [] };
    const list = [...this.session.players.values()].map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      score: Number(p.score.toFixed(1)),
      examScore: Number(p.examScore.toFixed(1)),
      correctCount: p.correctCount,
      answeredCount: p.answeredCount,
      streak: p.streak,
      maxStreak: p.maxStreak,
      lastDelta: Number(p.lastDelta.toFixed(1)),
      lastCorrect: p.lastCorrect,
      totalElapsedMs: p.totalElapsedMs
    }));

    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      if (a.totalElapsedMs !== b.totalElapsedMs) return a.totalElapsedMs - b.totalElapsedMs;
      return a.name.localeCompare(b.name, 'zh-CN');
    });

    list.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    return {
      top10: list.slice(0, 10),
      allRanked: list
    };
  }

  getPublicState(playerToken = '', _isAdmin = false) {
    const serverNowMs = Date.now();
    if (!this.session) {
      return {
        phase: 'idle',
        matchId: '',
        serverNowMs,
        playerCount: 0
      };
    }

    const s = this.session;
    const { top10, allRanked } = this.computeLeaderboard();
    const curQ = s.currentIndex >= 0 && s.currentIndex < s.questions.length
      ? s.questions[s.currentIndex]
      : null;

    let questionPayload = null;
    if (curQ && (s.phase === 'question' || s.phase === 'reveal')) {
      questionPayload = {
        index: s.currentIndex,
        total: s.questions.length,
        id: curQ.id,
        type: curQ.type,
        module: curQ.module,
        prompt: curQ.prompt,
        options: curQ.options,
        examPoints: curQ.examPoints
      };
      // ONLY expose answer & explanation during reveal! Never leak during question phase.
      if (s.phase === 'reveal') {
        questionPayload.answer = curQ.answer;
        questionPayload.explanation = curQ.explanation;
        questionPayload.optionCounts = s.lastOptionCounts || {};
        questionPayload.correctCount = s.lastCorrectCount || 0;
      }
    }

    const curAnswers = s.currentIndex >= 0 ? s.answersByQ[s.currentIndex] : null;
    const scoreMap = {};
    for (const r of allRanked) {
      const submittedChoice = curAnswers ? curAnswers.get(r.id)?.choices || null : null;
      scoreMap[r.id] = {
        rank: r.rank,
        score: r.score,
        examScore: r.examScore,
        delta: r.lastDelta,
        streak: r.streak,
        correctCount: r.correctCount,
        lastCorrect: r.lastCorrect,
        submitted: Boolean(submittedChoice),
        myChoices: submittedChoice
      };
    }

    const me = this.findPlayerByToken(playerToken);

    return {
      phase: s.phase,
      matchId: s.matchId,
      bankId: s.bankId,
      bankTitle: s.bankTitle,
      bankWasClassified: s.bankWasClassified,
      scope: s.scope,
      scoringMode: s.scoringMode,
      questionTimeSec: s.questionTimeSec,
      autoNextSec: s.autoNextSec,
      maxExamScore: s.maxExamScore,
      totalQuestions: s.questions.length,
      currentIndex: s.currentIndex,
      deadlineMs: s.deadlineMs,
      serverNowMs,
      playerCount: s.players.size,
      answeredCount: curAnswers ? curAnswers.size : 0,
      players: s.phase === 'lobby' ? this.getLobbyPlayersList() : undefined,
      question: questionPayload,
      top10,
      podium: s.phase === 'finished' ? allRanked.slice(0, 3) : undefined,
      scoreMap,
      me: me ? { id: me.id, name: me.name, color: me.color } : null
    };
  }

  openLobby(db, options = {}) {
    const bank = getBankFull(db, options.bankId);
    const scope = ['sim', 'full', 'quick10', 'custom'].includes(options.scope) ? options.scope : 'sim';
    const customCount = Math.max(1, Math.min(200, Math.round(Number(options.customCount) || 20)));
    const paper = selectQuestionsByScope(bank.questions, scope, true, customCount, bank.simBlueprint);
    if (paper.questions.length === 0) throw makeError('该题库没有可用题目');

    const questionTimeSec = Math.max(8, Math.min(90, Math.round(Number(options.questionTimeSec) || bank.defaultQuestionTimeSec || 20)));
    const scoringMode = options.scoringMode === 'exam' ? 'exam' : 'arena';
    const autoNextSec = Math.max(0, Math.min(30, Math.round(Number(options.autoNextSec) || 0))); // 0 = 手动切题（默认，方便大屏讲解）

    this.clearTimers();
    this.session = {
      matchId: `m_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      bankId: bank.id,
      bankTitle: bank.title,
      bankWasClassified: bank.status !== 'open',
      scope: paper.scope,
      scoringMode,
      questionTimeSec,
      autoNextSec,
      maxExamScore: paper.maxScore,
      questions: paper.questions,
      phase: 'lobby',
      currentIndex: -1,
      deadlineMs: 0,
      questionStartedMs: 0,
      startedAt: '',
      players: new Map(), // playerId -> playerObj
      tokenToId: new Map(),
      nameToId: new Map(),
      answersByQ: [], // Array<Map<playerId, { choices, elapsedMs, submittedAt }>>
      lastOptionCounts: {},
      lastCorrectCount: 0,
      archived: false
    };

    this.broadcastFullState();
    return this.getPublicState('', true);
  }

  joinPlayer({ name, playerToken = '' }) {
    if (!this.session) {
      throw makeError('社长尚未开启联机统考房间，请稍候或先去自主刷题', 409);
    }
    const s = this.session;
    if (s.phase === 'finished') {
      throw makeError('本场统考已结束，请等待社长开启下一场', 409);
    }

    // Reconnect by existing token first
    const existingByToken = this.findPlayerByToken(playerToken);
    const cleanName = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (existingByToken) {
      if (cleanName && cleanName !== existingByToken.name && s.phase === 'lobby') {
        const conflictId = s.nameToId.get(cleanName);
        if (!conflictId || conflictId === existingByToken.id) {
          s.nameToId.delete(existingByToken.name);
          existingByToken.name = cleanName;
          s.nameToId.set(cleanName, existingByToken.id);
          this.scheduleProgressBroadcast();
        }
      }
      return {
        playerId: existingByToken.id,
        playerToken: existingByToken.token,
        name: existingByToken.name,
        color: existingByToken.color,
        reconnected: true,
        state: this.getPublicState(existingByToken.token, false)
      };
    }

    if (!cleanName) throw makeError('请输入你的姓名或昵称后再加入');

    // If same name already exists in the room, allow seamless rejoin (phone switched WeChat/Safari or refreshed)
    const existingByNameId = s.nameToId.get(cleanName);
    if (existingByNameId) {
      const p = s.players.get(existingByNameId);
      if (p) {
        return {
          playerId: p.id,
          playerToken: p.token,
          name: p.name,
          color: p.color,
          reconnected: true,
          state: this.getPublicState(p.token, false)
        };
      }
    }

    if (s.players.size >= 120) {
      throw makeError('本场房间人数已达上限（120人）', 409);
    }

    const playerId = `p_${s.players.size + 1}_${crypto.randomBytes(2).toString('hex')}`;
    const token = crypto.randomBytes(16).toString('hex');
    const color = AVATAR_COLORS[s.players.size % AVATAR_COLORS.length];
    const player = {
      id: playerId,
      token,
      name: cleanName,
      color,
      score: 0,
      examScore: 0,
      correctCount: 0,
      answeredCount: 0,
      streak: 0,
      maxStreak: 0,
      lastDelta: 0,
      lastCorrect: null,
      totalElapsedMs: 0,
      joinedAt: Date.now()
    };

    s.players.set(playerId, player);
    s.tokenToId.set(token, playerId);
    s.nameToId.set(cleanName, playerId);

    this.scheduleProgressBroadcast();
    return {
      playerId,
      playerToken: token,
      name: cleanName,
      color,
      reconnected: false,
      state: this.getPublicState(token, false)
    };
  }

  kickPlayer(playerId) {
    if (!this.session) throw makeError('当前无进行中的房间', 409);
    const s = this.session;
    const p = s.players.get(String(playerId || ''));
    if (!p) return this.getPublicState('', true);
    s.players.delete(p.id);
    s.tokenToId.delete(p.token);
    s.nameToId.delete(p.name);
    this.broadcastFullState();
    return this.getPublicState('', true);
  }

  startMatch() {
    if (!this.session) throw makeError('请先开启统考房间并选择题库', 409);
    const s = this.session;
    if (s.phase !== 'lobby') throw makeError('统考已经开始', 409);

    this.clearTimers();
    s.phase = 'countdown';
    s.startedAt = new Date().toISOString();
    s.deadlineMs = Date.now() + 3200;
    this.broadcastFullState();

    this.phaseTimer = setTimeout(() => {
      if (this.session === s && s.phase === 'countdown') {
        this.launchQuestion(0);
      }
    }, 3200);
    this.phaseTimer.unref?.();

    return this.getPublicState('', true);
  }

  launchQuestion(index) {
    const s = this.session;
    if (!s) return;
    this.clearTimers();

    if (index >= s.questions.length) {
      s.phase = 'finished';
      s.deadlineMs = 0;
      this.broadcastFullState();
      return;
    }

    s.currentIndex = index;
    s.phase = 'question';
    s.questionStartedMs = Date.now();
    // Multi-select gets +5s extra breathing room automatically if default <= 20s? Keep user's exact fixed time!
    const durationMs = s.questionTimeSec * 1000;
    s.deadlineMs = s.questionStartedMs + durationMs;
    s.answersByQ[index] = new Map();
    s.lastOptionCounts = {};
    s.lastCorrectCount = 0;

    // Reset per-round visual delta before question starts
    for (const p of s.players.values()) {
      p.lastDelta = 0;
      p.lastCorrect = null;
    }

    this.broadcastFullState();

    // Auto-reveal right when countdown expires (+400ms network grace)
    this.phaseTimer = setTimeout(() => {
      if (this.session === s && s.phase === 'question' && s.currentIndex === index) {
        this.revealCurrentQuestion();
      }
    }, durationMs + 400);
    this.phaseTimer.unref?.();
  }

  submitAnswer({ playerToken, questionIndex, choices }) {
    if (!this.session) throw makeError('当前无进行中的统考', 409);
    const s = this.session;
    if (s.phase !== 'question') throw makeError('本题作答已结束', 409);

    const player = this.findPlayerByToken(playerToken);
    if (!player) throw makeError('请先输入姓名加入本场统考', 401);

    const qIdx = Number(questionIndex);
    if (qIdx !== s.currentIndex) throw makeError('题目已切换，请同步最新题目', 409);

    const now = Date.now();
    if (now > s.deadlineMs + 600) throw makeError('本题倒计时已结束', 409);

    const q = s.questions[qIdx];
    const validLetters = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, q.options.length);
    const cleanChoices = [...new Set(
      (Array.isArray(choices) ? choices : [choices])
        .map(c => String(c || '').trim().toUpperCase())
        .filter(c => validLetters.includes(c))
    )].sort();

    if (cleanChoices.length === 0) throw makeError('请先选择答案');
    if ((q.type === 'single' || q.type === 'judge') && cleanChoices.length > 1) {
      throw makeError('单选题/判断题只能选择 1 项');
    }

    const answerMap = s.answersByQ[qIdx];
    if (answerMap.has(player.id)) {
      return { ok: true, alreadySubmitted: true, myChoices: answerMap.get(player.id).choices };
    }

    const elapsedMs = Math.max(0, Math.min(s.questionTimeSec * 1000, now - s.questionStartedMs));
    answerMap.set(player.id, { choices: cleanChoices, elapsedMs, submittedAt: now });

    // Check if everyone connected has submitted (when >= 1 player)
    if (s.players.size > 0 && answerMap.size >= s.players.size) {
      // Short 350ms pause so the last person sees their tap register before reveal
      this.clearTimers();
      this.phaseTimer = setTimeout(() => {
        if (this.session === s && s.phase === 'question' && s.currentIndex === qIdx) {
          this.revealCurrentQuestion();
        }
      }, 350);
      this.phaseTimer.unref?.();
    } else {
      this.scheduleProgressBroadcast();
    }

    return {
      ok: true,
      alreadySubmitted: false,
      myChoices: cleanChoices,
      answeredCount: answerMap.size,
      playerCount: s.players.size
    };
  }

  revealCurrentQuestion() {
    if (!this.session) throw makeError('当前无进行中的统考', 409);
    const s = this.session;
    if (s.phase !== 'question') return this.getPublicState('', true);

    this.clearTimers();
    const q = s.questions[s.currentIndex];
    const answerMap = s.answersByQ[s.currentIndex] || new Map();
    const totalMs = Math.max(1000, s.questionTimeSec * 1000);

    const optionCounts = {};
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, q.options.length);
    for (const l of letters) optionCounts[l] = 0;

    let correctCount = 0;

    for (const player of s.players.values()) {
      const sub = answerMap.get(player.id);
      if (!sub) {
        player.streak = 0;
        player.lastDelta = 0;
        player.lastCorrect = false;
        continue;
      }

      player.answeredCount += 1;
      for (const ch of sub.choices) {
        if (optionCounts[ch] !== undefined) optionCounts[ch] += 1;
      }

      const isCorrect = sameAnswer(sub.choices, q.answer);
      player.lastCorrect = isCorrect;
      if (isCorrect) {
        correctCount += 1;
        player.correctCount += 1;
        player.streak += 1;
        if (player.streak > player.maxStreak) player.maxStreak = player.streak;
        player.totalElapsedMs += sub.elapsedMs;
        player.examScore = Number((player.examScore + (q.examPoints || 0)).toFixed(1));

        let delta;
        if (s.scoringMode === 'exam') {
          delta = q.examPoints || 1;
        } else {
          const base = ARENA_BASE_POINTS[q.type] || 1000;
          const speedRatio = Math.max(0, 1 - sub.elapsedMs / totalMs);
          const speedBonus = Math.round(base * 0.5 * speedRatio);
          const streakBonus = player.streak >= 5 ? 300 : player.streak >= 3 ? 200 : player.streak >= 2 ? 100 : 0;
          delta = base + speedBonus + streakBonus;
        }
        player.lastDelta = delta;
        player.score = Number((player.score + delta).toFixed(1));
      } else {
        player.streak = 0;
        player.lastDelta = 0;
      }
    }

    s.lastOptionCounts = optionCounts;
    s.lastCorrectCount = correctCount;
    s.phase = 'reveal';
    s.deadlineMs = s.autoNextSec > 0 ? Date.now() + s.autoNextSec * 1000 : 0;
    this.broadcastFullState();

    if (s.autoNextSec > 0) {
      const curIdx = s.currentIndex;
      this.phaseTimer = setTimeout(() => {
        if (this.session === s && s.phase === 'reveal' && s.currentIndex === curIdx) {
          this.launchQuestion(curIdx + 1);
        }
      }, s.autoNextSec * 1000);
      this.phaseTimer.unref?.();
    }

    return this.getPublicState('', true);
  }

  nextQuestion() {
    if (!this.session) throw makeError('当前无进行中的统考', 409);
    const s = this.session;
    if (s.phase === 'question') {
      return this.revealCurrentQuestion();
    }
    if (s.phase !== 'reveal') {
      throw makeError('当前阶段无法切换下一题', 409);
    }
    this.launchQuestion(s.currentIndex + 1);
    return this.getPublicState('', true);
  }

  finishMatch(db, { unlockBank = true } = {}) {
    if (!this.session) throw makeError('当前无进行中的统考', 409);
    const s = this.session;
    this.clearTimers();

    // If ended mid-question, reveal scores first
    if (s.phase === 'question') {
      this.revealCurrentQuestion();
    }

    s.phase = 'finished';
    s.deadlineMs = 0;

    const { top10, allRanked } = this.computeLeaderboard();
    const champion = allRanked[0];

    if (!s.archived) {
      s.archived = true;
      saveMatchHistory(db, {
        id: s.matchId,
        bankId: s.bankId,
        bankTitle: s.bankTitle,
        scope: s.scope,
        scoringMode: s.scoringMode,
        questionCount: s.questions.length,
        playerCount: s.players.size,
        championName: champion?.name || '暂无',
        championScore: champion?.score || 0,
        top10: top10.map(p => ({
          rank: p.rank,
          name: p.name,
          score: p.score,
          examScore: p.examScore,
          correctCount: p.correctCount
        })),
        startedAt: s.startedAt || new Date().toISOString(),
        endedAt: new Date().toISOString()
      });
    }

    let unlocked = false;
    if (unlockBank && s.bankId) {
      try {
        setBankStatus(db, s.bankId, 'open');
        unlocked = true;
      } catch {}
    }

    this.broadcastFullState();
    this.broadcastEvent('banks_updated', { bankId: s.bankId, unlocked });
    return {
      unlocked,
      state: this.getPublicState('', true)
    };
  }

  resetSession() {
    this.clearTimers();
    this.session = null;
    this.broadcastFullState();
    return this.getPublicState('', true);
  }
}

export const liveQuizEngine = new QuizLiveEngine();
