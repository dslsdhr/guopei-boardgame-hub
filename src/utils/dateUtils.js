export const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function parseYMD(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatYMD(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(ymd, days) {
  const dt = parseYMD(ymd);
  dt.setDate(dt.getDate() + days);
  return formatYMD(dt);
}

export function getWeekDays(mondayYmd) {
  return Array.from({ length: 7 }, (_, idx) => {
    const ymd = addDays(mondayYmd, idx);
    const dt = parseYMD(ymd);
    const mmdd = `${dt.getMonth() + 1}/${dt.getDate()}`;
    return {
      ymd,
      mmdd,
      weekdayLabel: WEEKDAY_NAMES[dt.getDay()],
      shortDay: idx + 1 // 1..7 (Mon..Sun)
    };
  });
}

export function formatPlayDateBadge(ymd) {
  const dt = parseYMD(ymd);
  return `${WEEKDAY_NAMES[dt.getDay()]} (${dt.getMonth() + 1}.${String(dt.getDate()).padStart(2, '0')})`;
}

export function shortenClassName(cls = '') {
  return cls
    .replace('数字化建运', '数建')
    .replace('国际化项目管理', '国际')
    .replace('营销技术支持', '营销')
    .replace('电网运行技术', '电运技')
    .replace('电网运行', '电运')
    .replace('电网设备', '电设')
    .replace('电网建设', '电建')
    .replace('直流运检', '直流')
    .replace('通信运检', '通信')
    .replace('财务金融', '财金')
    .replace('物资管理', '物资')
    .replace('人力资源', '人力');
}

const AVATAR_COLORS = [
  'bg-indigo-600',
  'bg-emerald-600',
  'bg-rose-600',
  'bg-amber-600',
  'bg-cyan-600',
  'bg-violet-600',
  'bg-teal-600',
  'bg-blue-600'
];

export function getAvatarColor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function formatForumTime(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${m}-${d} ${hh}:${mm}`;
}

export function getTableStartMin(t) {
  return typeof t.start_min === 'number' && t.start_min >= 0
    ? t.start_min
    : Number(t.start_hour || 0) * 60;
}

export function getTableEndMin(t) {
  return typeof t.end_min === 'number' && t.end_min > 0
    ? t.end_min
    : Number(t.end_hour || 24) * 60;
}

export function formatEndMinutes(endMin) {
  if (endMin === 1440) return '24:00';
  if (endMin > 1440) {
    const rem = endMin - 1440;
    return `次日${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
  }
  return `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
}

export function getTableStartLabel(t) {
  return t.start_time || `${String(t.start_hour).padStart(2, '0')}:00`;
}

export function getTableEndLabel(t) {
  if (t.end_time) return t.end_time;
  return formatEndMinutes(getTableEndMin(t));
}

export function parseCustomTimeString(raw) {
  const cleaned = String(raw || '').trim().replace(/：/g, ':');
  if (!cleaned) {
    return { ok: false, error: '请输入开始时间（24 小时制 HH:mm，如 09:30 或 14:00）' };
  }
  const match = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return { ok: false, error: '格式不正确：请按 HH:mm 输入（如 09:30、13:30 或 14:00）' };
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return { ok: false, error: '无效时间：小时须在 00-23，分钟须在 00-59' };
  }
  if (h < 6) {
    return { ok: false, error: '开始时间须在 06:00 - 23:59（下午场请填 24 小时制，如 14:00）' };
  }
  return {
    ok: true,
    startHour: h,
    startMinute: m,
    startMin: h * 60 + m,
    startTime: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  };
}

