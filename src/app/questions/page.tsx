'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { changeQuestion, listQuestionsForNote, undoQuestionChange, type QuestionUndo } from '@/lib/question-store';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import styles from './questions.module.css';

type QuestionRow = Awaited<ReturnType<typeof listQuestionsForNote>>[number];
const undoKey = 'rally-note:question-list:undo';

function storeUndo(undo: QuestionUndo | null) {
  try {
    if (undo) sessionStorage.setItem(undoKey, JSON.stringify(undo));
    else sessionStorage.removeItem(undoKey);
  } catch { /* The current page still supports Undo without browser storage. */ }
}

function QuestionsContent() {
  const params = useSearchParams();
  const scope = params.get('sourceNoteId') || undefined;
  const from = safeReturn(params.get('from'), scope ? '/notes/' + encodeURIComponent(scope) : '/questions');
  const current = '/questions' + (params.size ? '?' + params.toString() : '');
  const [rows, setRows] = useState<QuestionRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState<QuestionUndo | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const request = useRef(0);
  const keyboardSwitch = useRef<string | null>(null);

  // A question changes sections when toggled, so its focused switch is remounted.
  useEffect(() => {
    if (busy || !keyboardSwitch.current) return;
    const id = keyboardSwitch.current;
    keyboardSwitch.current = null;
    if (document.activeElement === document.body) document.getElementById(id)?.focus();
  }, [busy, rows]);

  const reload = useCallback(async () => {
    const version = ++request.current;
    try {
      const data = await listQuestionsForNote(scope);
      if (version === request.current) { setRows(data); setLoaded(true); }
    } catch {
      if (version === request.current) setError('Could not load your questions. Please try again.');
    }
  }, [scope]);

  useEffect(() => {
    setLoaded(false);
    void reload();
    try {
      const saved = JSON.parse(sessionStorage.getItem(undoKey) || 'null');
      if (saved?.questionId && saved.revision && typeof saved.message === 'string' &&
          (saved.field === 'status' || saved.field === 'visibility')) setUndo(saved);
    } catch { /* A missing or expired notice can be ignored. */ }
    const refresh = () => { void reload(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('rally-note-questions', refresh);
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rally-note-questions') : null;
    if (channel) channel.onmessage = refresh;
    return () => {
      ++request.current;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('rally-note-questions', refresh);
      channel?.close();
    };
  }, [reload]);

  async function act(operation: () => Promise<QuestionUndo | null>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await operation();
      storeUndo(next);
      setUndo(next);
      await reload();
    } catch { setError('Could not update the question. Please try again.'); }
    finally { setBusy(false); locked.current = false; }
  }

  return (
    <main className={'page-content ' + (undo ? styles.withFeedback : '')}>
      {scope && <Link className="back-link" href={from}>Back to Lesson Note</Link>}
      <h1 className="page-title">Questions for My Coach</h1>
      {scope && <p className={styles.scope}>From this lesson note · <Link className="btn-link" href="/questions">Show all</Link></p>}
      <Link href={withReturn('/questions/new', current)} className="btn-primary">Add a question</Link>
      {error && <p className="field-error" role="alert">{error}</p>}
      {!loaded && (error ? <button className="btn-secondary" onClick={() => { setError(''); void reload(); }}>Try again</button> : <p>Loading…</p>)}
      {loaded && (['open', 'resolved'] as const).map(status => {
        const items = rows.filter(q => q.status === status);
        return <section key={status} aria-labelledby={'group-' + status}>
          <h2 className="section-title" id={'group-' + status}>{status === 'open' ? 'Open' : 'Resolved'} ({items.length})</h2>
          {items.length === 0 && <p>No {status} questions.</p>}
          {items.map(q => <article key={q.id} className={'card ' + styles.row}>
            <h3 id={'question-' + q.id}>{q.wording}</h3>
            {q.sourceLesson && <p className={styles.source}>{formatDisplayDate(q.sourceLesson.date)} · {formatDisplayTime(q.sourceLesson.time)}</p>}
            <button type="button" role="switch" id={'question-status-' + q.id} className={styles.statusSwitch}
              aria-checked={status === 'resolved'} aria-describedby={'question-' + q.id} disabled={busy}
              onClick={event => {
                if (event.detail === 0) keyboardSwitch.current = event.currentTarget.id;
                void act(() => changeQuestion(q.id, status === 'open' ? 'resolved' : 'open'));
              }}>
              <span className={styles.switchTrack} aria-hidden="true" />
              Resolved
            </button>
            <button type="button" className="btn-link" disabled={busy}
              onClick={() => void act(() => changeQuestion(q.id, 'remove'))}>Remove from list</button>
          </article>)}
        </section>;
      })}
      {undo && <div className={'undo-banner ' + styles.feedback} role="status">
        <span>{undo.message}</span>
        <button type="button" disabled={busy} onClick={() => void act(async () => {
          if (!await undoQuestionChange(undo)) setError('This change was already updated. Your latest question was kept.');
          return null;
        })}>Undo</button>
      </div>}
    </main>
  );
}

export default function QuestionsPage() {
  return <Suspense fallback={<main className="page-content">Loading…</main>}><QuestionsContent /></Suspense>;
}
