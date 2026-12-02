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

