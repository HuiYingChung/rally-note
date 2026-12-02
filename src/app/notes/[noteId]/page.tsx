'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import PilotWordmark from '@/components/PilotWordmark';
import { getNote, getLesson, updateNote, deleteNote, getCancellationsByLesson } from '@/lib/db';
import { getSavedAnswerLinks } from '@/lib/question-store';
import type { LessonNote, Lesson, NoteQuestionLink, Cancellation } from '@/lib/types';
import { nowMs, toLocalDate, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { learningTopics, topicIdsForText } from '@/lib/knowledge';
import { noteTextError } from '@/lib/noteViews';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import styles from '../note-layout.module.css';

function NoteContent({ noteId }: { noteId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const legacyTopic = learningTopics.find(topic => topic.id === params.get('fromTopic'))?.id;
  const back = safeReturn(params.get('from'), legacyTopic ? '/topics/' + encodeURIComponent(legacyTopic) : '/notes');
  const path = withReturn('/notes/' + encodeURIComponent(noteId), back);
  const [note, setNote] = useState<LessonNote>();
  const [lesson, setLesson] = useState<Lesson>();
  const [archive, setArchive] = useState<Cancellation>();
  const [answers, setAnswers] = useState<NoteQuestionLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [topics, setTopics] = useState('');
  const [reminders, setReminders] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    let generation = 0;
    async function refreshQuestions() {
      const ticket = ++generation;
      try {
        const rows = await getSavedAnswerLinks(noteId);
        if (active && ticket === generation) setAnswers(rows);
      } catch { if (active) setError('Questions could not be loaded. Reload to try again.'); }
    }
    async function load() {
      try {
        const saved = await getNote(noteId);
        if (!active || !saved) return;
        const [session, events] = await Promise.all([saved.lessonId ? getLesson(saved.lessonId) : undefined,
          saved.kind === 'cancelled' ? getCancellationsByLesson(saved.lessonId) : Promise.resolve([])]);
        if (!active) return;
        setNote(saved); setLesson(session); setArchive(events.find(c => c.archiveNoteId === saved.id));
        await refreshQuestions();
      } catch { if (active) setError('Lesson note could not be loaded. Reload to try again.'); }
      finally { if (active) setLoading(false); }
    }
    void load();
    window.addEventListener('focus', refreshQuestions);
    window.addEventListener('rally-note-questions', refreshQuestions);
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('rally-note-questions');
    channel?.addEventListener('message', refreshQuestions);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshQuestions);
      window.removeEventListener('rally-note-questions', refreshQuestions);
      channel?.close();
    };
  }, [noteId]);

  function edit(saved: LessonNote) {
    setText(saved.originalText || saved.acceptedTranscript || '');
    setTopics(saved.practiceTopics); setReminders(saved.coachReminders);
    setEditing(true); setError('');
  }

  async function commit(remove: boolean) {
    if (!note || inFlight.current) return;
    if (!remove) {
      const invalid = answers.length ? '' : noteTextError(note.kind, text);
      if (invalid) { setError(invalid); return; }
    }
    inFlight.current = true; setBusy(true); setError('');
    try {
      if (remove) {
        await deleteNote(note.id);
        router.replace(back.split('?')[0] === '/notes' ? back : '/notes');
      } else {
        const regular = note.kind === 'regular';
        const updated: LessonNote = { ...note, originalText: text, updatedAt: nowMs() };
        if (regular) {
          updated.practiceTopics = topics;
          updated.coachReminders = reminders;
          updated.topicIds = topicIdsForText([text, topics, reminders].join('\n'));
        }
        await updateNote(updated);
        setNote(updated); setEditing(false);
      }
    } catch {
      setError(remove ? 'Could not delete this note. Try again.' : 'Could not save changes. Your edits are still here.');
    } finally { inFlight.current = false; setBusy(false); }
  }

  const returnLink = <Link href={back} className="back-link">{returnLabel(back)}</Link>;
  if (loading) return <p className="page-content">Loading…</p>;
  if (!note) return <main className="page-content">{returnLink}<p role="alert">{error || 'Note not found.'}</p></main>;
  if (confirm) return <main className="page-content" data-note-confirmation>
    <h1 className="page-title">Delete this note?</h1>
    <p>Deleting this note cannot be undone.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className={styles.actions}>
      <button className="btn-primary" disabled={busy} onClick={() => { setConfirm(false); setError(''); }}>Keep note</button>
      <button className="btn-danger" disabled={busy} onClick={() => commit(true)}>{busy ? 'Deleting…' : 'Delete note'}</button>
    </div>
  </main>;

  const cancelled = note.kind === 'cancelled';
  const date = archive?.sessionDate || lesson?.date || note.date || toLocalDate(new Date(note.createdAt));
  const time = archive?.sessionTime || lesson?.time;
  const personal = note.originalText || note.acceptedTranscript || '';
  const title = cancelled ? 'Cancelled Lesson Note' : lesson ? 'Lesson Note' : 'Note';
  const lessonDate = <>{formatDisplayDate(date)}{time && <> · {formatDisplayTime(time)}</>}</>;
  if (editing) return <main className="page-content">
    {returnLink}
    <h1 className="page-title">{title}</h1>
    {lessonDate && <p className={styles.meta}>{lessonDate}</p>}
    <form className={styles.editForm} onSubmit={event => { event.preventDefault(); void commit(false); }}>
      <div className="form-group"><label htmlFor="edit-note">{cancelled ? 'My notes (optional)' : 'Lesson notes'}</label>
        <textarea id="edit-note" value={text} onChange={e => { setText(e.target.value); setError(''); }} rows={5} disabled={busy} />
      </div>
      {!cancelled && <>
        <div className="form-group"><label htmlFor="edit-topic">Practice topics</label>
          <textarea id="edit-topic" value={topics} onChange={e => setTopics(e.target.value)} rows={2} disabled={busy} /></div>
        <div className="form-group"><label htmlFor="edit-reminders">Coach reminders</label>
          <textarea id="edit-reminders" value={reminders} onChange={e => setReminders(e.target.value)} rows={2} disabled={busy} /></div>
      </>}
      {error && <p role="alert" className="field-error">{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
        <button type="button" className="btn-danger" disabled={busy} onClick={() => { setConfirm(true); setError(''); }}>Delete note</button>
      </div>
    </form>
  </main>;

  return <main className="page-content pilot-screen pilot-detail">
    <div className="pilot-masthead">
      <PilotWordmark />
      {returnLink}
    </div>
    <header className="pilot-heading">
      <p className={styles.meta}>Saved note</p>
      <h1 className="page-title">{title}</h1>
      {lessonDate && <p className="pilot-meta">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M7.5 3v4m9-4v4M3.5 10h17" />
        </svg>
        <span>{lessonDate}</span>
      </p>}
      <details className={styles.noteMenu}><summary>Note actions</summary>
        <button type="button" className="btn-link" onClick={() => edit(note)}>Edit note</button>
        <button type="button" className="btn-link" onClick={() => setConfirm(true)}>Delete note</button>
      </details>
    </header>

    {(personal || cancelled) && <section className="pilot-section pilot-personal">
      <h2 className="section-title">{cancelled ? 'My notes' : 'My note'}
        <svg aria-hidden="true" width="54" height="28" viewBox="0 0 54 28" fill="none" stroke="currentColor">
          <path d="M1 1h52v26H1z M1 3.5h52m-52 21h52M4.5 1v26m45-26v26M19 1v26m16-26v26M27 0v28M1 14h18m16 0h18" />
        </svg>
      </h2>
      <p className="pilot-note-text">{personal || 'No personal notes.'}</p>
    </section>}

    {!cancelled && (note.practiceTopics || note.coachReminders || !!note.aiSuggestions?.length) && <section className="pilot-section pilot-summary">
      <h2 className="section-title">Reviewed summary</h2>
      {note.practiceTopics && <div className="card pilot-card">
        <h3>Lesson observations</h3>
        <p className="pilot-note-text">{note.practiceTopics}</p>
      </div>}
      {note.coachReminders && <div className="card pilot-card">
        <h3>Coach feedback</h3><p className="pilot-note-text">{note.coachReminders}</p>
      </div>}
      {!!note.aiSuggestions?.length && <div className="card pilot-card">
        <h3>AI suggestions</h3><ul>{note.aiSuggestions.map(line => <li key={line}>{line}</li>)}</ul>
      </div>}
    </section>}

    {!cancelled && (personal || note.topicIds?.length > 0) && <Link href={withReturn('/notes/' + encodeURIComponent(noteId) + '/concept', path)} className="btn-primary pilot-concept">
      Find related concepts
    </Link>}

    {!!answers.length && <section className="pilot-section" aria-label="Saved coach answers">
      <h2 className="section-title">Coach answers</h2>
      {answers.map(link => <div className="card pilot-card" key={link.questionId}>
        <h3>{link.wording}</h3><p className="pilot-note-text">{link.answer}</p>
      </div>)}
    </section>}
    {error && <p role="alert" className="field-error">{error}</p>}
  </main>;
}

export default function NoteDetailPage() {
  const { noteId } = useParams<{ noteId: string }>();
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NoteContent key={noteId} noteId={noteId} /></Suspense>;
}
