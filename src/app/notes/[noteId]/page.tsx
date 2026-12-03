'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link, { useAppRouter } from '@/components/AppNavigation';
import PilotWordmark from '@/components/PilotWordmark';
import DeleteNoteButton from '@/components/DeleteNoteButton';
import { getNote, getLesson, updateNote, getCancellationsByLesson, getLinksByNote, NoteEditConflict } from '@/lib/db';
import { isExplicitNoteTie } from '@/lib/question-store';
import type { LessonNote, Lesson, NoteQuestionLink, Cancellation } from '@/lib/types';
import { toLocalDate, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { inferredNoteTopicIds, learningTopics } from '@/lib/knowledge';
import { noteTextError } from '@/lib/noteViews';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import styles from '../note-layout.module.css';

function NoteContent({ noteId }: { noteId: string }) {
  const router = useAppRouter();
  const params = useSearchParams();
  const legacyTopic = learningTopics.find(topic => topic.id === params.get('fromTopic'))?.id;
  const back = safeReturn(params.get('from'), legacyTopic ? '/topics/' + encodeURIComponent(legacyTopic) : '/notes');
  const path = withReturn('/notes/' + encodeURIComponent(noteId), back);
  const [note, setNote] = useState<LessonNote>();
  const [lesson, setLesson] = useState<Lesson>();
  const [archive, setArchive] = useState<Cancellation>();
  const [answers, setAnswers] = useState<NoteQuestionLink[]>([]);
  const [archivedQuestions, setArchivedQuestions] = useState<NoteQuestionLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [conflict, setConflict] = useState<LessonNote>();
  const [text, setText] = useState('');
  const [topics, setTopics] = useState('');
  const [reminders, setReminders] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  useEffect(() => {
    if (!editing && wasEditing.current) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  useEffect(() => {
    let active = true;
    let generation = 0;
    async function refreshQuestions() {
      const ticket = ++generation;
      try {
        const rows = await getLinksByNote(noteId);
        if (active && ticket === generation) {
          setAnswers(rows.filter(isExplicitNoteTie));
          setArchivedQuestions(rows.filter(link => link.statusAtCancellation || !isExplicitNoteTie(link)));
        }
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
    setConflict(undefined); setEditing(true); setError('');
  }

  async function saveEdits() {
    if (!note || inFlight.current) return;
    const invalid = answers.length ? '' : noteTextError(note.kind, text);
    if (invalid) { setError(invalid); return; }
    inFlight.current = true; setBusy(true); setError('');
    try {
      const updated: LessonNote = { ...note, originalText: text };
      delete updated.acceptedTranscript;
      if (note.kind === 'regular') {
        updated.practiceTopics = topics;
        updated.coachReminders = reminders;
        updated.topicIds = inferredNoteTopicIds(updated);
      }
      const saved = await updateNote(updated, note.updatedAt);
      if (!saved.lessonId) { setLesson(undefined); setArchive(undefined); }
      setNote(saved); setConflict(undefined); setEditing(false);
    } catch (cause) {
      if (cause instanceof NoteEditConflict) {
        const latest = cause.latest;
        if (text === (note.originalText || note.acceptedTranscript || '')) setText(latest.originalText || latest.acceptedTranscript || '');
        if (topics === note.practiceTopics) setTopics(latest.practiceTopics);
        if (reminders === note.coachReminders) setReminders(latest.coachReminders);
        setNote(latest);
        setConflict(latest);
        setError(cause.message + ' Review both versions before saving.');
      } else {
        setError(cause instanceof Error ? cause.message : 'Could not save changes. Your edits are still here.');
      }
    } finally { inFlight.current = false; setBusy(false); }
  }

  const returnLink = <Link href={back} className="back-link">{returnLabel(back)}</Link>;
  if (loading) return <p className="page-content">Loading…</p>;
  if (!note) return <main className="page-content">{returnLink}<p role="alert">{error || 'Note not found.'}</p></main>;

  const cancelled = note.kind === 'cancelled';
  const date = archive?.sessionDate || lesson?.date || note.date || toLocalDate(new Date(note.createdAt));
  const time = archive?.sessionTime || lesson?.time;
  const personal = note.originalText || note.acceptedTranscript || '';
  const hasSummary = Boolean(note.practiceTopics || note.coachReminders || note.aiSuggestions?.length);
  const title = cancelled ? 'Cancelled Lesson Note' : lesson ? 'Lesson Note' : 'Note';
  const lessonDate = <>{formatDisplayDate(date)}{time && <> · {formatDisplayTime(time)}</>}</>;
  const heading = <div className="item-with-delete">
    <h1 className="page-title">{title}</h1>
    <DeleteNoteButton noteId={noteId} disabled={busy}
      description={formatDisplayDate(date) + (personal ? ' — ' + personal.slice(0, 60) : '')}
      onDeleted={() => {
        const destination = back.split(/[?#]/)[0];
        const deletedPath = '/notes/' + encodeURIComponent(noteId);
        router.replace(destination === deletedPath || destination.startsWith(deletedPath + '/') ? '/notes' : back);
      }} />
  </div>;
  if (editing) return <main className="page-content">
    {returnLink}
    {heading}
    {lessonDate && <p className={styles.meta}>{lessonDate}</p>}
    <form className={styles.editForm} onSubmit={event => { event.preventDefault(); void saveEdits(); }}>
      <div className="form-group"><label htmlFor="edit-note">{cancelled ? 'My notes (optional)' : 'Lesson notes'}</label>
        <textarea id="edit-note" autoFocus value={text} onChange={e => { setText(e.target.value); setError(''); }} rows={5} disabled={busy} />
      </div>
      {!cancelled && <>
        <div className="form-group"><label htmlFor="edit-topic">Practice topics</label>
          <textarea id="edit-topic" value={topics} onChange={e => setTopics(e.target.value)} rows={2} disabled={busy} /></div>
        <div className="form-group"><label htmlFor="edit-reminders">Coach reminders</label>
          <textarea id="edit-reminders" value={reminders} onChange={e => setReminders(e.target.value)} rows={2} disabled={busy} /></div>
      </>}
      {error && <p role="alert" className="field-error">{error}</p>}
      {conflict && <section className="card" aria-label="Latest saved version">
        <h2 className="section-title">Latest saved version</h2>
        <p className="whitespace-pre-wrap">{conflict.originalText || conflict.acceptedTranscript || 'No personal notes.'}</p>
        {conflict.practiceTopics && <p className="whitespace-pre-wrap"><strong>Practice topics</strong><br />{conflict.practiceTopics}</p>}
        {conflict.coachReminders && <p className="whitespace-pre-wrap"><strong>Coach reminders</strong><br />{conflict.coachReminders}</p>}
      </section>}
      <div className={styles.actions}>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : conflict ? 'Save reviewed edits' : 'Save changes'}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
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
      {heading}
      {lessonDate && <p className="pilot-meta">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M7.5 3v4m9-4v4M3.5 10h17" />
        </svg>
        <span>{lessonDate}</span>
      </p>}
      <button ref={editButton} type="button" className={'btn-link ' + styles.editNote} onClick={() => edit(note)}>Edit note</button>
    </header>

    <section className="pilot-section pilot-personal">
      <h2 className="section-title">{cancelled ? 'My notes' : 'My note'}
        <svg aria-hidden="true" width="54" height="28" viewBox="0 0 54 28" fill="none" stroke="currentColor">
          <path d="M1 1h52v26H1z M1 3.5h52m-52 21h52M4.5 1v26m45-26v26M19 1v26m16-26v26M27 0v28M1 14h18m16 0h18" />
        </svg>
      </h2>
      <p className="pilot-note-text">{personal.trim() ? personal : 'No personal notes.'}</p>
    </section>

    {!cancelled && <section className="pilot-section pilot-summary">
      <h2 className="section-title">Reviewed summary</h2>
      {!hasSummary && <p>No summary yet.</p>}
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

    {cancelled && !!archivedQuestions.length && <section className="pilot-section" aria-labelledby="archived-questions">
      <h2 className="section-title" id="archived-questions">Archived questions</h2>
      {archivedQuestions.map(link => <div className="card pilot-card" key={link.questionId}>
        <h3>{link.wording}</h3>
        {link.statusAtCancellation && <p>{link.statusAtCancellation === 'open' ? 'Open' : 'Resolved'} at cancellation</p>}
      </div>)}
    </section>}
    {!!answers.length && <section className="pilot-section" aria-labelledby="linked-questions">
      <h2 className="section-title" id="linked-questions">Linked questions</h2>
      {answers.map(link => <div className="card pilot-card" key={link.questionId}>
        <h3>{link.wording}</h3>
        {link.answer && <p className="pilot-note-text">{link.answer}</p>}
      </div>)}
    </section>}
    {!cancelled && <Link href={withReturn('/notes/' + encodeURIComponent(noteId) + '/concept', path)} className="btn-primary pilot-concept">
      Find related concepts
    </Link>}
    {error && <p role="alert" className="field-error">{error}</p>}
  </main>;
}

export default function NoteDetailPage() {
  const { noteId } = useParams<{ noteId: string }>();
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NoteContent key={noteId} noteId={noteId} /></Suspense>;
}
