'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { seedIfNeeded } from '@/lib/seed';

export default function StorageGate({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let active = true;
    setBlocked(false);
    const onBlocked = () => setBlocked(true);
    window.addEventListener('rallynote-storage-blocked', onBlocked);
    seedIfNeeded().then(
      () => { if (active) setStatus('ready'); },
      () => { if (active) setStatus('error'); }
    );
    return () => { active = false; window.removeEventListener('rallynote-storage-blocked', onBlocked); };
  }, [attempt]);
  if (status === 'ready') return <>{children}</>;
  return <main className="page-content">
    {status === 'error' ? <>
      <p role="alert">RallyNote could not open your local journal. Check that browser storage is available, then try again.</p>
      <button className="btn-secondary" onClick={() => { setStatus('loading'); setAttempt(n => n + 1); }}>Try again</button>
    </> : <p role="status" className={blocked ? 'error-text' : undefined}>{blocked ? 'Close other RallyNote tabs to finish updating your journal.' : 'Opening your journal…'}</p>}
  </main>;
}
