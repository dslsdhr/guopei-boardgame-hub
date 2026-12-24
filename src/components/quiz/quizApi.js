export const PLAYER_TOKEN_KEY = 'bgclub_quiz_player_token';
export const PLAYER_NAME_KEY = 'bgclub_quiz_player_name';
export const ADMIN_TOKEN_KEY = 'bgclub_admin_token';

export async function quizApi(path, { method = 'GET', body, adminToken, playerToken } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (adminToken) headers['X-Admin-Token'] = adminToken;
  if (playerToken) headers['X-Quiz-Player-Token'] = playerToken;

  const res = await fetch('/api/quiz/' + path, {
    method,
    cache: 'no-store',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function quizAdminApi(path, { method = 'GET', body, adminToken } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (adminToken) headers['X-Admin-Token'] = adminToken;

  const res = await fetch('/api/admin/quiz/' + path, {
    method,
    cache: 'no-store',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `管理操作失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const TYPE_LABEL = {
  single: '单选题',
  multi: '多选题',
  judge: '判断题'
};

export const TYPE_COLOR = {
  single: 'bg-sky-100 text-sky-800 border-sky-200',
  multi: 'bg-violet-100 text-violet-800 border-violet-200',
  judge: 'bg-amber-100 text-amber-800 border-amber-200'
};

export const OPTION_THEMES = [
  { bg: 'bg-rose-600 hover:bg-rose-500', border: 'border-rose-400/50', badge: 'bg-rose-800/70 text-rose-100', bar: 'bg-rose-500' },
  { bg: 'bg-blue-600 hover:bg-blue-500', border: 'border-blue-400/50', badge: 'bg-blue-800/70 text-blue-100', bar: 'bg-blue-500' },
  { bg: 'bg-amber-500 hover:bg-amber-400', border: 'border-amber-300/50', badge: 'bg-amber-800/70 text-amber-100', bar: 'bg-amber-500' },
  { bg: 'bg-emerald-600 hover:bg-emerald-500', border: 'border-emerald-400/50', badge: 'bg-emerald-800/70 text-emerald-100', bar: 'bg-emerald-500' },
  { bg: 'bg-purple-600 hover:bg-purple-500', border: 'border-purple-400/50', badge: 'bg-purple-800/70 text-purple-100', bar: 'bg-purple-500' },
  { bg: 'bg-cyan-600 hover:bg-cyan-500', border: 'border-cyan-400/50', badge: 'bg-cyan-800/70 text-cyan-100', bar: 'bg-cyan-500' }
];

export const BANK_IMPORT_TEMPLATE = JSON.stringify(
  [
    {
      type: 'single',
      module: '模块名称',
      prompt: '这里填写单选题题干（ ）',
      options: ['选项A内容', '选项B内容', '选项C内容', '选项D内容'],
      answer: ['B'],
      explanation: '这里填写精简解析'
    },
    {
      type: 'multi',
      module: '模块名称',
      prompt: '这里填写多选题题干（ ）',
      options: ['选项A', '选项B', '选项C', '选项D'],
      answer: ['A', 'C'],
      explanation: '多选需全选对才得分'
    },
    {
      type: 'judge',
      module: '模块名称',
      prompt: '这里填写判断题题干。',
      options: ['正确', '错误'],
      answer: ['A'],
      explanation: 'A=正确，B=错误'
    }
  ],
  null,
  2
);
