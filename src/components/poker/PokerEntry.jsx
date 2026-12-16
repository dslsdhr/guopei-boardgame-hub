import { lazy, Suspense, useEffect, useState } from 'react';
import { Spade, Lock } from 'lucide-react';

const PokerRoom = lazy(() => import('./PokerRoom'));

export default function PokerEntry({ members, currentUser }) {
  const [open,setOpen] = useState(location.hash === '#poker');
  useEffect(() => {
    const change = () => setOpen(location.hash === '#poker');
    window.addEventListener('hashchange',change);
    return () => window.removeEventListener('hashchange',change);
  },[]);
  function close() {
    if (location.hash === '#poker') history.replaceState(history.state,'',location.pathname + location.search);
    setOpen(false);
  }
  return <div className="pt-5 pb-24 text-center">
    <button className="inline-flex min-h-11 items-center gap-1.5 px-4 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
      onClick={() => setOpen(true)}><Spade size={14}/>德州筹码台<Lock size={12}/></button>
    {open && <Suspense fallback={<p className="text-xs text-slate-500">正在打开筹码台…</p>}>
      <PokerRoom members={members} defaultName={currentUser?.name || ''} onClose={close}/>
    </Suspense>}
  </div>;
}
