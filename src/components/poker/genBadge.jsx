export function generationLabel(reviveCount) {
  const gen = (reviveCount || 0) + 1;
  if (gen < 2) return '';
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (gen <= 10) return (gen === 10 ? '十' : digits[gen]) + '世';
  if (gen < 20) return '十' + digits[gen % 10] + '世';
  if (gen < 100) {
    const tens = Math.floor(gen / 10);
    const ones = gen % 10;
    return digits[tens] + '十' + (ones ? digits[ones] : '') + '世';
  }
  return gen + '世';
}

export function GenBadge({ count, size = 'sm' }) {
  const label = generationLabel(count);
  if (!label) return null;
  const cls = size === 'xs'
    ? 'px-1 py-0 text-[9px] leading-[14px]'
    : 'px-1.5 py-[1px] text-[10px] leading-[15px]';
  return (
    <span
      title={`第 ${(count || 0) + 1} 世（已复活 ${count} 次）`}
      className={
        'inline-flex items-center justify-center shrink-0 rounded-full font-black tracking-tight ' +
        'bg-gradient-to-b from-amber-200 via-yellow-400 to-amber-500 text-amber-950 ' +
        'ring-1 ring-amber-200/90 shadow-[0_1px_4px_rgba(245,158,11,0.55)] ' +
        cls
      }
    >
      {label}
    </span>
  );
}
