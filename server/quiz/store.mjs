import crypto from 'node:crypto';
import { DEFAULT_QUIZ_BANKS } from './seedBanks.mjs';

export const SIM_EXAM_BLUEPRINT = {
  single: { count: 20, points: 3 },
  multi: { count: 5, points: 4 },
  judge: { count: 10, points: 2 }
};

export function normalizeBlueprint(raw) {
  if (!raw || typeof raw !== 'object') return SIM_EXAM_BLUEPRINT;
  const parsePart = (part, fallback) => {
    const count = Math.max(0, Math.min(200, Math.round(Number(part?.count))));
    const points = Number(part?.points);
    return {
      count: Number.isFinite(count) && part?.count !== undefined ? count : fallback.count,
      points: Number.isFinite(points) && points > 0 && points <= 100 ? Number(points.toFixed(2)) : fallback.points
    };
  };
  return {
    single: parsePart(raw.single, SIM_EXAM_BLUEPRINT.single),
    multi: parsePart(raw.multi, SIM_EXAM_BLUEPRINT.multi),
    judge: parsePart(raw.judge, SIM_EXAM_BLUEPRINT.judge)
  };
}

function parseStoredBlueprint(jsonStr) {
  if (!jsonStr) return SIM_EXAM_BLUEPRINT;
  try {
    return normalizeBlueprint(JSON.parse(jsonStr));
  } catch {
    return SIM_EXAM_BLUEPRINT;
  }
}

function makeError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function normalizeQuestion(raw, idx) {
  if (!raw || typeof raw !== 'object') {
    throw makeError(`第 ${idx + 1} 题格式错误`);
  }
  const type = String(raw.type || '').trim().toLowerCase();
  if (!['single', 'multi', 'judge'].includes(type)) {
    throw makeError(`第 ${idx + 1} 题题型无效（仅支持 single / multi / judge）`);
  }
  const prompt = String(raw.prompt || '').trim();
  if (!prompt) throw makeError(`第 ${idx + 1} 题题干不能为空`);

  let options = Array.isArray(raw.options)
    ? raw.options.map(o => String(o ?? '').trim()).filter(Boolean)
    : [];
  if (type === 'judge' && options.length === 0) {
    options = ['正确', '错误'];
  }
  if (options.length < 2 || options.length > 6) {
    throw makeError(`第 ${idx + 1} 题选项数量须在 2～6 项之间`);
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, options.length);
  let ansList = Array.isArray(raw.answer)
    ? raw.answer
    : String(raw.answer || '').toUpperCase().replace(/[^A-F]/g, '').split('');
  ansList = [...new Set(ansList.map(a => String(a).trim().toUpperCase()).filter(a => letters.includes(a)))].sort();

  if (type === 'judge') {
    const rawAnsStr = Array.isArray(raw.answer) ? raw.answer.join('') : String(raw.answer || '').trim();
    if (['正确', '对', '√', 'T', 'TRUE'].includes(rawAnsStr.toUpperCase())) ansList = ['A'];
    else if (['错误', '错', '×', 'F', 'FALSE'].includes(rawAnsStr.toUpperCase())) ansList = ['B'];
  }

  if (ansList.length === 0) {
    throw makeError(`第 ${idx + 1} 题缺少有效标准答案`);
  }
  if ((type === 'single' || type === 'judge') && ansList.length !== 1) {
    throw makeError(`第 ${idx + 1} 题（单选/判断）标准答案只能有 1 项`);
  }

  return {
    id: String(raw.id || `q_${idx + 1}`).trim().slice(0, 40),
    type,
    module: String(raw.module || '综合').trim().slice(0, 40),
    prompt: prompt.slice(0, 600),
    options: options.map(o => o.slice(0, 240)),
    answer: ansList,
    explanation: String(raw.explanation || '').trim().slice(0, 600)
  };
}

export function normalizeQuestions(list) {
  if (!Array.isArray(list) || list.length === 0) {
    throw makeError('题库至少需要包含 1 道题目');
  }
  const seen = new Set();
  return list.map((q, idx) => {
    const nq = normalizeQuestion(q, idx);
    if (seen.has(nq.id)) nq.id = `${nq.id}_${idx + 1}`;
    seen.add(nq.id);
    return nq;
  });
}

export function initQuizTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS quiz_banks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      module_tag TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'classified',
      default_question_time_sec INTEGER NOT NULL DEFAULT 20,
      questions_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      unlocked_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS quiz_matches (
      id TEXT PRIMARY KEY,
      bank_id TEXT NOT NULL,
      bank_title TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'sim',
      scoring_mode TEXT NOT NULL DEFAULT 'arena',
      question_count INTEGER NOT NULL DEFAULT 0,
      player_count INTEGER NOT NULL DEFAULT 0,
      champion_name TEXT NOT NULL DEFAULT '',
      champion_score INTEGER NOT NULL DEFAULT 0,
      top10_json TEXT NOT NULL DEFAULT '[]',
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_quiz_matches_ended ON quiz_matches(ended_at DESC);
  `);

  const cols = db.prepare('PRAGMA table_info(quiz_banks)').all().map(c => c.name);
  if (!cols.includes('sim_blueprint_json')) {
    db.exec("ALTER TABLE quiz_banks ADD COLUMN sim_blueprint_json TEXT NOT NULL DEFAULT ''");
  }

  const nowIso = new Date().toISOString();
  const insertSeed = db.prepare(`
    INSERT OR IGNORE INTO quiz_banks (
      id, title, subtitle, module_tag, status, default_question_time_sec,
      questions_json, created_at, updated_at, unlocked_at, sim_blueprint_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
  `);

  for (const bank of DEFAULT_QUIZ_BANKS) {
    const cleanQuestions = normalizeQuestions(bank.questions);
    const bpJson = bank.simBlueprint ? JSON.stringify(normalizeBlueprint(bank.simBlueprint)) : '';
    insertSeed.run(
      bank.id,
      bank.title,
      bank.subtitle || '',
      bank.moduleTag || '',
      bank.status || 'classified',
      bank.defaultQuestionTimeSec || 20,
      JSON.stringify(cleanQuestions),
      nowIso,
      nowIso,
      bpJson
    );
  }
}

function summarizeBankRow(row, isAdmin = false) {
  const questions = JSON.parse(row.questions_json || '[]');
  const bp = parseStoredBlueprint(row.sim_blueprint_json);
  let singleCount = 0;
  let multiCount = 0;
  let judgeCount = 0;
  const moduleSet = new Set();
  for (const q of questions) {
    if (q.type === 'single') singleCount++;
    else if (q.type === 'multi') multiCount++;
    else if (q.type === 'judge') judgeCount++;
    if (q.module) moduleSet.add(q.module);
  }
  const simSingle = Math.min(bp.single.count, singleCount);
  const simMulti = Math.min(bp.multi.count, multiCount);
  const simJudge = Math.min(bp.judge.count, judgeCount);
  const simMaxScore = Number(
    (
      simSingle * bp.single.points +
      simMulti * bp.multi.points +
      simJudge * bp.judge.points
    ).toFixed(1)
  );
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    moduleTag: row.module_tag,
    status: row.status, // 'classified' | 'open'
    isClassified: row.status !== 'open',
    canPractice: isAdmin || row.status === 'open',
    defaultQuestionTimeSec: row.default_question_time_sec || 20,
    totalCount: questions.length,
    singleCount,
    multiCount,
    judgeCount,
    simBlueprint: bp,
    simCounts: {
      single: simSingle,
      multi: simMulti,
      judge: simJudge,
      total: simSingle + simMulti + simJudge,
      maxScore: simMaxScore,
      singlePoints: bp.single.points,
      multiPoints: bp.multi.points,
      judgePoints: bp.judge.points
    },
    modules: [...moduleSet],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    unlockedAt: row.unlocked_at || ''
  };
}

export function listBanks(db, isAdmin = false) {
  const rows = db.prepare('SELECT * FROM quiz_banks ORDER BY created_at DESC, id ASC').all();
  return rows.map(r => summarizeBankRow(r, isAdmin));
}

export function getBankFull(db, bankId) {
  const row = db.prepare('SELECT * FROM quiz_banks WHERE id = ?').get(String(bankId || ''));
  if (!row) throw makeError('题库不存在', 404);
  const meta = summarizeBankRow(row, true);
  const questions = JSON.parse(row.questions_json || '[]');
  return { ...meta, questions };
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function selectQuestionsByScope(questions, scope = 'sim', shuffle = false, customCount = 0, blueprint = SIM_EXAM_BLUEPRINT) {
  const bp = normalizeBlueprint(blueprint);
  const singles = questions.filter(q => q.type === 'single');
  const multis = questions.filter(q => q.type === 'multi');
  const judges = questions.filter(q => q.type === 'judge');

  if (scope === 'sim') {
    const pickedS = shuffleArray(singles).slice(0, bp.single.count)
      .map(q => ({ ...q, examPoints: bp.single.points }));
    const pickedM = shuffleArray(multis).slice(0, bp.multi.count)
      .map(q => ({ ...q, examPoints: bp.multi.points }));
    const pickedJ = shuffleArray(judges).slice(0, bp.judge.count)
      .map(q => ({ ...q, examPoints: bp.judge.points }));
    const list = [...pickedS, ...pickedM, ...pickedJ];
    const maxScore = Number(list.reduce((acc, q) => acc + q.examPoints, 0).toFixed(1));
    return { questions: list, maxScore, scope: 'sim', blueprint: bp };
  }

  if (scope === 'quick10') {
    const sPick = shuffleArray(singles).slice(0, 5).map(q => ({ ...q, examPoints: bp.single.points }));
    const mPick = shuffleArray(multis).slice(0, 2).map(q => ({ ...q, examPoints: bp.multi.points }));
    const jPick = shuffleArray(judges).slice(0, 3).map(q => ({ ...q, examPoints: bp.judge.points }));
    const list = [...sPick, ...mPick, ...jPick];
    const maxScore = Number(list.reduce((acc, q) => acc + q.examPoints, 0).toFixed(1));
    return { questions: list, maxScore, scope: 'quick10', blueprint: bp };
  }

  if (scope === 'custom' && customCount > 0) {
    const pool = shuffleArray(questions).slice(0, Math.min(customCount, questions.length)).map(q => ({
      ...q,
      examPoints: bp[q.type]?.points ?? 2
    }));
    const maxScore = Number(pool.reduce((acc, q) => acc + q.examPoints, 0).toFixed(1));
    return { questions: pool, maxScore, scope: 'custom', blueprint: bp };
  }

  // 'full'
  const ordered = [
    ...(shuffle ? shuffleArray(singles) : singles).map(q => ({ ...q, examPoints: bp.single.points })),
    ...(shuffle ? shuffleArray(multis) : multis).map(q => ({ ...q, examPoints: bp.multi.points })),
    ...(shuffle ? shuffleArray(judges) : judges).map(q => ({ ...q, examPoints: bp.judge.points }))
  ];
  const maxScore = Number(ordered.reduce((acc, q) => acc + q.examPoints, 0).toFixed(1));
  return { questions: ordered, maxScore, scope: 'full', blueprint: bp };
}

export function buildPracticePaper(db, bankId, { scope = 'full', shuffle = false } = {}, isAdmin = false) {
  const bank = getBankFull(db, bankId);
  if (bank.status !== 'open' && !isAdmin) {
    throw makeError('【绝密启用前】该题库尚未解封，请等待社长开放并结束统考后再自主刷题！', 403);
  }
  const paper = selectQuestionsByScope(bank.questions, scope, shuffle, 0, bank.simBlueprint);
  return {
    bank: {
      id: bank.id,
      title: bank.title,
      subtitle: bank.subtitle,
      moduleTag: bank.moduleTag,
      status: bank.status,
      isClassified: bank.status !== 'open'
    },
    scope: paper.scope,
    maxScore: paper.maxScore,
    blueprint: paper.blueprint,
    questions: paper.questions
  };
}

export function createBank(db, payload) {
  const title = String(payload?.title || '').trim().slice(0, 80);
  if (!title) throw makeError('请输入题库名称');
  const subtitle = String(payload?.subtitle || '').trim().slice(0, 160);
  const moduleTag = String(payload?.moduleTag || '国培课程').trim().slice(0, 40);
  const status = payload?.status === 'open' ? 'open' : 'classified';
  const defaultTime = Math.max(8, Math.min(120, Math.round(Number(payload?.defaultQuestionTimeSec) || 20)));
  const questions = normalizeQuestions(payload?.questions);
  const bpJson = payload?.simBlueprint ? JSON.stringify(normalizeBlueprint(payload.simBlueprint)) : '';

  const id = String(payload?.id || `bank_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const nowIso = new Date().toISOString();

  const exists = db.prepare('SELECT id FROM quiz_banks WHERE id = ?').get(id);
  if (exists) throw makeError('题库 ID 已存在，请更换或使用编辑功能', 409);

  db.prepare(`
    INSERT INTO quiz_banks (
      id, title, subtitle, module_tag, status, default_question_time_sec,
      questions_json, created_at, updated_at, unlocked_at, sim_blueprint_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, title, subtitle, moduleTag, status, defaultTime,
    JSON.stringify(questions), nowIso, nowIso, status === 'open' ? nowIso : '', bpJson
  );

  return summarizeBankRow(db.prepare('SELECT * FROM quiz_banks WHERE id = ?').get(id), true);
}

export function updateBank(db, bankId, payload) {
  const existing = db.prepare('SELECT * FROM quiz_banks WHERE id = ?').get(String(bankId || ''));
  if (!existing) throw makeError('题库不存在', 404);

  const title = payload?.title !== undefined ? String(payload.title).trim().slice(0, 80) : existing.title;
  if (!title) throw makeError('题库名称不能为空');
  const subtitle = payload?.subtitle !== undefined ? String(payload.subtitle).trim().slice(0, 160) : existing.subtitle;
  const moduleTag = payload?.moduleTag !== undefined ? String(payload.moduleTag).trim().slice(0, 40) : existing.module_tag;
  const defaultTime = payload?.defaultQuestionTimeSec !== undefined
    ? Math.max(8, Math.min(120, Math.round(Number(payload.defaultQuestionTimeSec) || 20)))
    : existing.default_question_time_sec;
  const questionsJson = payload?.questions !== undefined
    ? JSON.stringify(normalizeQuestions(payload.questions))
    : existing.questions_json;
  const bpJson = payload?.simBlueprint !== undefined
    ? (payload.simBlueprint ? JSON.stringify(normalizeBlueprint(payload.simBlueprint)) : '')
    : (existing.sim_blueprint_json || '');

  let status = existing.status;
  let unlockedAt = existing.unlocked_at;
  if (payload?.status === 'open' || payload?.status === 'classified') {
    status = payload.status;
    if (status === 'open' && !unlockedAt) unlockedAt = new Date().toISOString();
    if (status === 'classified') unlockedAt = '';
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE quiz_banks
    SET title = ?, subtitle = ?, module_tag = ?, status = ?,
        default_question_time_sec = ?, questions_json = ?,
        updated_at = ?, unlocked_at = ?, sim_blueprint_json = ?
    WHERE id = ?
  `).run(title, subtitle, moduleTag, status, defaultTime, questionsJson, nowIso, unlockedAt, bpJson, existing.id);

  return summarizeBankRow(db.prepare('SELECT * FROM quiz_banks WHERE id = ?').get(existing.id), true);
}

export function setBankStatus(db, bankId, status) {
  if (!['classified', 'open'].includes(status)) {
    throw makeError('无效的题库保密状态');
  }
  return updateBank(db, bankId, { status });
}

export function deleteBank(db, bankId) {
  const existing = db.prepare('SELECT id FROM quiz_banks WHERE id = ?').get(String(bankId || ''));
  if (!existing) throw makeError('题库不存在', 404);
  db.prepare('DELETE FROM quiz_banks WHERE id = ?').run(existing.id);
  return { deleted: true, id: existing.id };
}

export function saveMatchHistory(db, record) {
  const id = record.id || `match_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  db.prepare(`
    INSERT OR REPLACE INTO quiz_matches (
      id, bank_id, bank_title, scope, scoring_mode, question_count,
      player_count, champion_name, champion_score, top10_json, started_at, ended_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    record.bankId,
    record.bankTitle,
    record.scope || 'sim',
    record.scoringMode || 'arena',
    Number(record.questionCount || 0),
    Number(record.playerCount || 0),
    String(record.championName || ''),
    Number(record.championScore || 0),
    JSON.stringify(record.top10 || []),
    record.startedAt || new Date().toISOString(),
    record.endedAt || new Date().toISOString()
  );
  return id;
}

export function listMatchHistory(db, limit = 15) {
  const rows = db.prepare('SELECT * FROM quiz_matches ORDER BY ended_at DESC LIMIT ?').all(limit);
  return rows.map(r => ({
    id: r.id,
    bankId: r.bank_id,
    bankTitle: r.bank_title,
    scope: r.scope,
    scoringMode: r.scoring_mode,
    questionCount: r.question_count,
    playerCount: r.player_count,
    championName: r.champion_name,
    championScore: r.champion_score,
    top10: JSON.parse(r.top10_json || '[]'),
    startedAt: r.started_at,
    endedAt: r.ended_at
  }));
}
