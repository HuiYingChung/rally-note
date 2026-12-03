'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/components/AppNavigation';
import { useSearchParams } from 'next/navigation';
import { changeQuestion, listQuestionsForNote, undoQuestionChange, type QuestionUndo } from '@/lib/question-store';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import { journalSessionIsOpen } from '@/lib/journal-session';
import QuestionAnswer from './QuestionAnswer';
import styles from './questions.module.css';

type QuestionRow = Awaited<ReturnType<typeof listQuestionsForNote>>[number];
const undoKey = 'rally-note:question-list:undo';

function storeUndo(undo: QuestionUndo | null) {
  if (!journalSessionIsOpen()) return;
  try {
    if (undo) sessionStorage.setItem(undoKey, JSON.stringify(undo));
    else sessionStorage.removeItem(undoKey);
  } catch { /* The current page still supports Undo without browser storage. */ }
}

function QuestionsRoute() {
  const scope = useSearchParams().get('sourceNoteId') || undefined;
  return <QuestionsContent key={scope || ''} scope={scope} />;
}

function QuestionsContent({ scope }: { scope?: string }) {
  const params = useSearchParams();
  const from = safeReturn(params.get('from'), scope ? '/notes/' + encodeURIComponent(scope) : '/questions');
  const current = '/questions' + (params.size ? '?' + params.toString() : '');
  const [rows, setRows] = useState<QuestionRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState<QuestionUndo | null>(null);
  const [busy, setBusy] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const locked = useRef(false);
  const request = useRef(0);
  const keyboardSwitch = useRef<{ id: string; checked: boolean } | null>(null);

  // A question changes sections when toggled, so its focused switch is remounted.
  useEffect(() => {
    const pending = keyboardSwitch.current;
    if (busy || !pending) return;
    const control = document.getElementById(pending.id);
    if (control?.getAttribute('aria-checked') !== String(pending.checked)) return;
    keyboardSwitch.current = null;
    if (document.activeElement === document.body) control.focus();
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
      if (saved?.field === 'visibility' && saved.previous === true && saved.questionId && saved.revision &&
          typeof saved.message === 'string') setUndo(saved);
      else if (saved) storeUndo(null);
    } catch { /* A missing or expired notice can be ignored. */ }
    const refresh = () => { void reload(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('rally-note-questions', refresh);
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rally-note-questions') : null;
    if (channel) channel.onmessage = refresh;
    return () => {
      request.current = request.current + 1;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('rally-note-questions', refresh);
      channel?.close();
    };
  }, [reload]);

  function rememberRemoval(removal: QuestionUndo | null) {
    storeUndo(removal);
    setUndo(removal);
  }

  async function act(operation: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
      await reload();
    } catch {
      keyboardSwitch.current = null;
      setError('Could not update the question. Please try again.');
    }
    finally { setBusy(false); locked.current = false; }
  }

  return (
    <main className={'page-content ' + (undo ? styles.withFeedback : '')}>
      {scope && <Link className="back-link" href={from}>Back to Lesson Note</Link>}
      <h1 className="page-title">My Questions</h1>
      {scope && <p className={styles.scope}>From this lesson note · <Link className="btn-link" href="/questions">Show all</Link></p>}
      <Link href={withReturn('/questions/new', current)} className="btn-primary">Add a question</Link>
      {error && <p className="field-error" role="alert">{error}</p>}
      {!loaded && (error ? <button className="btn-secondary" onClick={() => { setError(''); void reload(); }}>Try again</button> : <p>Loading…</p>)}
      {loaded && (['open', 'resolved'] as const).map(status => {
        const items = rows.filter(q => q.status === status);
        return <section key={status} aria-labelledby={'group-' + status}>
          <h2 className="section-title" id={'group-' + status}>{status === 'open' ? 'Open' : 'Resolved'} ({items.length})</h2>
          {items.length === 0 && <p>No {status} questions.</p>}
          {items.map(q => <article key={q.id} className={styles.questionCard} aria-labelledby={'question-' + q.id}>
            <h3 id={'question-' + q.id}>{q.wording}</h3>
            <p className={styles.source}>Asked <time dateTime={q.askedDate}>{formatDisplayDate(q.askedDate)}</time></p>
            {q.answer && <p className={styles.answerText}><strong>Answer</strong>{q.answer}</p>}
            {q.ties.map(tie => <Link key={tie.noteId} className="btn-link" href={withReturn('/notes/' + encodeURIComponent(tie.noteId), current)}>
              View note · {formatDisplayDate(tie.date)}{tie.time && <> · {formatDisplayTime(tie.time)}</>}
            </Link>)}
            <div className={styles.questionActions}>
              <button type="button" role="switch" id={'question-status-' + q.id} className={styles.statusSwitch}
                aria-label="Open or Resolved" aria-checked={status === 'resolved'}
                aria-describedby={'question-' + q.id + ' status-label-' + q.id} aria-disabled={busy}
                onClick={event => {
                  if (locked.current) return;
                  if (event.detail === 0) keyboardSwitch.current = { id: event.currentTarget.id, checked: status === 'open' };
                  void act(() => changeQuestion(q.id, status === 'open' ? 'resolved' : 'open'));
                }}>
                <span className={styles.switchTrack} aria-hidden="true" />
                <span id={'status-label-' + q.id}>{status === 'open' ? 'Open' : 'Resolved'}</span>
              </button>
              <QuestionAnswer question={q} disabled={busy} draftAnswer={answerDrafts[q.id]}
                onDraftChange={value => setAnswerDrafts(current => {
                  const next = { ...current };
                  if (value === undefined) delete next[q.id];
                  else next[q.id] = value;
                  return next;
                })} />
            </div>
            <button type="button" className="btn-link" disabled={busy}
              onClick={() => void act(async () => {
                const removal = await changeQuestion(q.id, 'remove');
                if (removal) rememberRemoval(removal);
              })}>Remove from list</button>
          </article>)}
        </section>;
      })}
      {undo && <div className={'undo-banner ' + styles.feedback} role="status">
        <span>{undo.message}</span>
        <button type="button" disabled={busy} onClick={() => void act(async () => {
          if (!await undoQuestionChange(undo)) setError('This change was already updated. Your latest question was kept.');
          rememberRemoval(null);
        })}>Undo</button>
      </div>}
    </main>
  );
}

export default function QuestionsPage() {
  return <Suspense fallback={<main className="page-content">Loading…</main>}><QuestionsRoute /></Suspense>;
}
