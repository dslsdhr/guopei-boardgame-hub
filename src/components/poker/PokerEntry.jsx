import { lazy, Suspense, useEffect, useState } from 'react';
import { Spade, Lock } from 'lucide-react';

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

  // Once the user finishes logging into the main site after clicking PokerEntry, open immediately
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
    <div className="pt-5 pb-24 text-center">
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-1.5 px-4 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
        onClick={handleOpenClick}
      >
        <Spade size={14} />
        德州筹码台
        <Lock size={12} />
      </button>
      {open && currentUser && (
        <Suspense fallback={<p className="text-xs text-slate-500">正在打开筹码台…</p>}>
          <PokerRoom
            members={members}
            currentUser={currentUser}
            initialRoomId={initialRoomId}
            onClose={close}
          />
        </Suspense>
      )}
    </div>
  );
}
