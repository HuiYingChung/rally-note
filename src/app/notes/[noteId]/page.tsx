'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getNote, getLesson, updateNote, deleteNote, getLinksByNote, getQuestion, getCancellationsByLesson } from '@/lib/db';
import type { LessonNote, Lesson, NoteQuestionLink, Cancellation } from '@/lib/types';
import { nowMs, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { learningTopics, topicIdsForText } from '@/lib/knowledge';
import { noteTextError } from '@/lib/noteViews';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';

async function questionHistory(id: string) {
  const links = await getLinksByNote(id);
  return Promise.all(links.map(async link => {
    const question = await getQuestion(link.questionId);
    return question ? { ...link, status: question.status } : link;
  }));
}

function NoteContent({ noteId }: { noteId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const legacyTopic = learningTopics.find(topic => topic.id === params.get('fromTopic'))?.id;
  const back = safeReturn(params.get('from'), legacyTopic ? '/topics/' + encodeURIComponent(legacyTopic) : '/notes');
  const path = withReturn('/notes/' + encodeURIComponent(noteId), back);
  const [note, setNote] = useState<LessonNote>();
  const [lesson, setLesson] = useState<Lesson>();
  const [archive, setArchive] = useState<Cancellation>();
  const [questions, setQuestions] = useState<NoteQuestionLink[]>([]);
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
        const rows = await questionHistory(noteId);
        if (active && ticket === generation) setQuestions(rows);
      } catch { if (active) setError('Questions could not be loaded. Reload to try again.'); }
    }
    async function load() {
      try {
        const saved = await getNote(noteId);
        if (!active || !saved) return;
        const [session, events] = await Promise.all([getLesson(saved.lessonId),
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
      const invalid = noteTextError(note.kind, text);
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
  if (!note) return <div className="page-content">{returnLink}<p role="alert">{error || 'Note not found.'}</p></div>;
  if (confirm) return <div className="page-content" data-note-confirmation>
    <h1 className="page-title">Delete this note?</h1>
    <p>Deleting this note cannot be undone.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <button className="btn-secondary" disabled={busy} onClick={() => { setConfirm(false); setError(''); }}>Keep note</button>
    <button className="btn-danger" disabled={busy} onClick={() => commit(true)}>{busy ? 'Deleting…' : 'Delete note'}</button>
  </div>;

  const cancelled = note.kind === 'cancelled';
  const date = archive?.sessionDate || lesson?.date;
  const time = archive?.sessionTime || lesson?.time;
  const personal = note.originalText || note.acceptedTranscript || '';
  return <div className="page-content">
    {returnLink}
    <h1 className="page-title">{cancelled ? 'Cancelled Lesson Note' : 'Lesson Note'}</h1>
    {date && time && <p>{formatDisplayDate(date)} · {formatDisplayTime(time)}</p>}
    {editing ? <form onSubmit={event => { event.preventDefault(); void commit(false); }}>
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
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
      <button type="button" className="btn-danger" disabled={busy} onClick={() => { setConfirm(true); setError(''); }}>Delete note</button>
    </form> : <>
      {(personal || cancelled) && <section><h2 className="section-title">{cancelled ? 'My notes' : 'Lesson notes'}</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{personal || 'No personal notes.'}</p></section>}
      {!cancelled && (note.practiceTopics || note.coachReminders) && <section>
        <h2 className="section-title">AI summary</h2>
        {note.practiceTopics && <><h3>Practice topics</h3><p style={{whiteSpace:'pre-wrap'}}>{note.practiceTopics}</p></>}
        {note.coachReminders && <><h3>Coach reminders</h3><p style={{whiteSpace:'pre-wrap'}}>{note.coachReminders}</p></>}
      </section>}
      <section><h2 className="section-title">Questions for my coach</h2>
        {questions.length ? questions.map(q => <div key={q.questionId} className="card"><p>{q.wording}</p>
          <span className={'status-badge status-' + q.status}>{q.status === 'open' ? 'Open' : 'Resolved'}</span></div>) : <p>No saved questions.</p>}
      </section>
      {error && <p role="alert" className="field-error">{error}</p>}
      <div style={{marginTop:16}}>
        <button className="btn-secondary" onClick={() => edit(note)}>Edit</button>
        {!cancelled && <>
          <Link href={withReturn('/questions?sourceNoteId=' + encodeURIComponent(noteId), path)} className="btn-secondary">Coach questions</Link>
          <Link href={withReturn('/notes/' + encodeURIComponent(noteId) + '/concept', path)} className="btn-secondary">Find related concepts</Link>
        </>}
      </div>
    </>}
  </div>;
}

export default function NoteDetailPage() {
  const { noteId } = useParams<{ noteId: string }>();
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NoteContent key={noteId} noteId={noteId} /></Suspense>;
}
