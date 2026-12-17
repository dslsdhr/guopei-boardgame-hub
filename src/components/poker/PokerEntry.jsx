import { lazy, Suspense, useEffect, useState } from 'react';
import { Wand2 } from 'lucide-react';

const PokerRoom = lazy(() => import('./PokerRoom'));

function parsePokerHash() {
  const h = location.hash || '';
  if (h === '#poker') return { open: true, roomId: '' };
  const m = h.match(/^#poker\/([a-zA-Z0-9_-]+)$/);
  if (m) return { open: true, roomId: m[1] };
  return { open: false, roomId: '' };
}

export default function PokerEntry({ members, currentUser, ensureLoggedIn }) {
  const [open, setOpen] = useState(() => parsePokerHash().open);
  const [initialRoomId, setInitialRoomId] = useState(() => parsePokerHash().roomId);
  const [pendingOpen, setPendingOpen] = useState(false);

  useEffect(() => {
    const change = () => {
      const parsed = parsePokerHash();
      if (parsed.open) {
        setInitialRoomId(parsed.roomId);
        if (currentUser) setOpen(true);
        else {
          setPendingOpen(true);
          ensureLoggedIn?.();
        }
      } else {
        setOpen(false);
      }
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [currentUser, ensureLoggedIn]);

  // Once the user finishes logging into the main site after clicking entry, open immediately
  useEffect(() => {
    if (pendingOpen && currentUser) {
      setPendingOpen(false);
      setOpen(true);
    }
  }, [pendingOpen, currentUser]);

  function handleOpenClick() {
    if (!currentUser) {
      setPendingOpen(true);
      ensureLoggedIn?.();
      return;
    }
    setOpen(true);
  }

  function close() {
    if (location.hash.startsWith('#poker')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    setOpen(false);
    setInitialRoomId('');
  }

  return (
    <>
      <button
        type="button"
        title="妙妙工具"
        aria-label="妙妙工具"
        className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-400/35 text-xs font-bold text-amber-200 cursor-pointer transition-colors shrink-0"
        onClick={handleOpenClick}
      >
        <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        <span>妙妙工具</span>
      </button>
      {open && currentUser && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs text-white text-xs font-semibold">
              正在打开妙妙工具…
            </div>
          }
        >
          <PokerRoom
            members={members}
            currentUser={currentUser}
            initialRoomId={initialRoomId}
            onClose={close}
          />
        </Suspense>
      )}
    </>
  );
}
