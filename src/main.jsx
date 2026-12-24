import React, { lazy, Suspense, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

const App = lazy(() => import('./App'));
const QuizHub = lazy(() => import('./components/quiz/QuizHub'));

function isQuizHash() {
  return (window.location.hash || '').startsWith('#quiz');
}

function readStoredUser() {
  try {
    const raw = localStorage.getItem('bgclub_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Lightweight Root Router:
 * - Opening `#quiz` directly (e.g. 50 students scanning QR / tapping WeChat link) loads ONLY the small
 *   lazy-split QuizHub chunk without fetching boardgame `/api/bootstrap`, `/api/forum`, `/api/events`,
 *   or 30+ boardgame cover JPGs — cutting initial per-student bandwidth by ~10x!
 */
function RootShell() {
  const [quizMode, setQuizMode] = useState(() => isQuizHash());

  useEffect(() => {
    const onHash = () => setQuizMode(isQuizHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (quizMode) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm font-bold">
            正在进入国培线上答题竞技场…
          </div>
        }
      >
        <QuizHub
          currentUser={readStoredUser()}
          onClose={() => {
            history.replaceState(history.state, '', window.location.pathname + window.location.search);
            setQuizMode(false);
          }}
        />
      </Suspense>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 text-slate-600 flex items-center justify-center text-sm font-bold">
          正在加载国培桌游社…
        </div>
      }
    >
      <App />
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootShell />
  </React.StrictMode>
);
