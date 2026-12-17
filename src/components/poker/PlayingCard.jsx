const suits = { s: '♠', h: '♥', d: '♦', c: '♣' };
const suitNames = { s: '黑桃', h: '红桃', d: '方片', c: '梅花' };

const sizes = {
  xs: 'w-6 h-[34px] rounded-[5px] text-[11px]',
  sm: 'w-7 h-10 rounded-md text-[13px]',
  board: 'w-[42px] h-[58px] sm:w-[56px] sm:h-[78px] rounded-lg text-[17px] sm:text-2xl',
  md: 'w-[clamp(2.5rem,11vw,4rem)] aspect-[5/7] rounded-lg text-[clamp(1.05rem,4.4vw,1.7rem)]',
  lg: 'w-12 h-[68px] sm:w-14 sm:h-[78px] rounded-xl text-2xl'
};

const radiusBySize = {
  xs: 'rounded-[5px]',
  sm: 'rounded-md',
  board: 'rounded-lg',
  md: 'rounded-lg',
  lg: 'rounded-xl'
};

const backPattern = {
  backgroundColor: '#143d63',
  backgroundImage:
    'repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,0.22) 4px 5px), ' +
    'repeating-linear-gradient(-45deg, transparent 0 4px, rgba(255,255,255,0.22) 4px 5px)'
};

export default function PlayingCard({
  card,
  size = 'md',
  highlight = false,
  faceDown = false,
  dim = false
}) {
  const sizeCls = sizes[size] || sizes.md;
  const radCls = radiusBySize[size] || 'rounded-lg';

  if (!card) {
    return (
      <span
        aria-hidden="true"
        className={'inline-flex shrink-0 border border-dashed border-emerald-100/25 bg-black/15 ' + sizeCls}
      />
    );
  }

  const isSecret = card === '??';
  const showFront = !isSecret && !faceDown;
  const rank = !isSecret ? (card[0] === 'T' ? '10' : card[0]) : '';
  const suit = !isSecret ? card[1] : '';
  const isRed = !isSecret && 'hd'.includes(suit);

  const label = isSecret
    ? '未公开的底牌'
    : faceDown
    ? '已隐藏的底牌'
    : suitNames[suit] + rank + (highlight ? '，最佳五张' : '');

  return (
    <span
      role="img"
      aria-label={label}
      className={
        'pk-card-scene inline-block shrink-0 select-none leading-none ' +
        sizeCls +
        (dim ? ' opacity-55' : '')
      }
    >
      <span className={'pk-card-inner block ' + (showFront ? 'is-flipped' : '')}>
        {/* Back face */}
        <span
          style={backPattern}
          className={
            'pk-card-face flex items-center justify-center border-2 border-white/95 shadow-sm text-amber-200/90 ' +
            radCls
          }
        >
          <span className="rounded-full bg-[#143d63]/95 px-1 text-[0.65em] leading-none">✦</span>
        </span>

        {/* Front face */}
        <span
          className={
            'pk-card-face pk-card-front flex flex-col items-center justify-center bg-gradient-to-b from-white to-slate-50 font-extrabold shadow-sm ' +
            radCls +
            ' ' +
            (isRed ? 'text-rose-700' : 'text-slate-900') +
            (highlight
              ? ' ring-[3px] ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.65)]'
              : ' ring-1 ring-black/15')
          }
        >
          {!isSecret && (
            <>
              <span className="tracking-tighter">{rank}</span>
              <span className="font-serif -mt-0.5">{suits[suit]}</span>
            </>
          )}
        </span>
      </span>
    </span>
  );
}
