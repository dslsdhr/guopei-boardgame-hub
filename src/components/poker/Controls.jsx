import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function Notice() {
  return <p className="text-center text-xs leading-5 text-slate-500">仅用于社团线下娱乐虚拟筹码记录，筹码不具有货币价值，不可交易或兑换</p>;
}

export function ErrorMessage({ error, clear }) {
  return error ? <div role="alert" className="flex items-center justify-between rounded-xl bg-rose-50 px-3 text-sm text-rose-800">
    {error}<button aria-label="关闭提示" className="pk-icon" onClick={clear}><X size={16}/></button>
  </div> : null;
}

export function Dialog({ title, onClose, children, full=false, error, clear }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  },[]);
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}
    className={'poker border-0 p-0 overflow-y-auto text-left text-slate-900 tabular-nums ' + (full ?
      'fixed inset-0 z-40 m-0 h-dvh w-screen max-w-none max-h-none bg-[#edf3f1]' :
      'm-auto w-[min(94vw,32rem)] max-h-[92dvh] rounded-3xl bg-white shadow-2xl backdrop:bg-slate-950/65')}>
    {!full && <header className="sticky top-0 z-10 bg-white border-b border-slate-100 px-4 py-1">
      <div className="flex items-center justify-between"><h2 className="font-bold text-base">{title}</h2>
        <button className="pk-icon" aria-label="关闭" onClick={onClose}><X size={19}/></button></div>
      <ErrorMessage error={error} clear={clear}/>
    </header>}
    {children}
  </dialog>;
}
