'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { seedIfNeeded } from '@/lib/seed';
import { journalResetKey, syncJournalSession } from '@/lib/clear-all-data';
import { getDB } from '@/lib/db';
import { closeJournalSession, openJournalSession } from '@/lib/journal-session';

export default function StorageGate({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'cleared'>('loading');
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let active = true;
    let ready = false;
    let loadedRevision: string | undefined;
    setBlocked(false);
    const onBlocked = () => setBlocked(true);
    window.addEventListener('rallynote-storage-blocked', onBlocked);
    const checkReset = async () => {
      if (!ready) return;
      try {
        const db = await getDB();
        const reset = await db.get('appMeta', journalResetKey);
        if (active && reset?.revision && reset.revision !== loadedRevision) {
          closeJournalSession();
          syncJournalSession(reset.revision);
          setStatus('cleared');
        }
      } catch { /* Retry when the tab next regains focus. */ }
    };
    const onStorage = (event: StorageEvent) => { if (event.key === journalResetKey) void checkReset(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('rallynote-journal-changed', checkReset);
    window.addEventListener('focus', checkReset);
    window.addEventListener('pageshow', checkReset);
    seedIfNeeded().then(
      revision => {
        if (!active) return;
        syncJournalSession(revision);
        openJournalSession(revision);
        loadedRevision = revision;
        ready = true;
        setStatus('ready');
      },
      () => { if (active) setStatus('error'); }
    );
    return () => {
      active = false;
      window.removeEventListener('rallynote-storage-blocked', onBlocked);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('rallynote-journal-changed', checkReset);
      window.removeEventListener('focus', checkReset);
      window.removeEventListener('pageshow', checkReset);
    };
  }, [attempt]);
  useEffect(() => {
    // Unmount the old forms (including their draft-exit guards) before navigating.
    if (status === 'cleared') window.location.replace('/calendar');
  }, [status]);
  if (status === 'ready') return <>{children}</>;
  return <main className="page-content">
    {status === 'error' ? <>
      <p role="alert">RallyNote could not open your local journal. Check that browser storage is available, then try again.</p>
      <button className="btn-secondary" onClick={() => { setStatus('loading'); setAttempt(n => n + 1); }}>Try again</button>
    </> : <p role="status" className={blocked ? 'error-text' : undefined}>{blocked ? 'Close other RallyNote tabs to finish updating your journal.' : 'Opening your journal…'}</p>}
  </main>;
}
