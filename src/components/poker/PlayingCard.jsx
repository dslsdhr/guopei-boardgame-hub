const suits = { s:'♠', h:'♥', d:'♦', c:'♣' };
const suitNames = { s:'黑桃', h:'红桃', d:'方片', c:'梅花' };
const sizes = {
  sm:'w-7 h-10 rounded-md text-[14px]',
  md:'w-[clamp(2.6rem,13vw,4.5rem)] aspect-[5/7] rounded-lg text-[clamp(1.15rem,5vw,1.9rem)]',
  lg:'w-12 h-[66px] sm:w-14 sm:h-[76px] rounded-lg text-2xl'
};
const pattern = {
  backgroundColor:'#164267',
  backgroundImage:'repeating-linear-gradient(45deg, transparent 0 4px, #ffffff38 4px 5px), repeating-linear-gradient(-45deg, transparent 0 4px, #ffffff38 4px 5px)'
};

export default function PlayingCard({ card, size = 'md', highlight = false }) {
  const base = 'inline-flex shrink-0 flex-col items-center justify-center leading-none select-none ' + sizes[size];
  if (!card) return <span aria-hidden="true" className={base + ' border border-dashed border-white/35 bg-black/10'}/>;
  if (card === '??') return <span role="img" aria-label="未公开的底牌" style={pattern}
    className={base + ' border-2 border-white shadow-sm text-white'}>
    <span className="rounded-full bg-[#164267] px-0.5">♠</span>
  </span>;
  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = card[1];
  return <span role="img" aria-label={suitNames[suit] + rank + (highlight ? '，最佳五张' : '')}
    className={base + ' bg-white shadow-sm font-extrabold ' + ('hd'.includes(suit) ? 'text-rose-700' : 'text-slate-900') +
      (highlight ? ' ring-[3px] ring-amber-400 shadow-amber-400/40' : ' ring-1 ring-black/10')}>
    <span>{rank}</span>
    <span className="font-serif">{suits[suit]}</span>
  </span>;
}
