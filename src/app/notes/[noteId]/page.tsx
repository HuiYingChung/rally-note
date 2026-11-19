'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getNote, getLesson, saveNote, deleteNote, getLinksByNote, getQuestion } from '@/lib/db';
import type { LessonNote, Lesson, CoachQuestion } from '@/lib/types';
import { now, formatDisplayDate, formatDisplayTime } from '@/lib/clock';

export default function NoteDetailPage() {
  const { noteId } = useParams<{ noteId: string }>();
  const router = useRouter();
  const [note, setNote] = useState<LessonNote | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [questions, setQuestions] = useState<CoachQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [editTopics, setEditTopics] = useState('');
  const [editReminders, setEditReminders] = useState('');
  const [editError, setEditError] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load() {
    const n = await getNote(noteId);
    if (!n) { setLoading(false); return; }
    setNote(n);
    const l = await getLesson(n.lessonId);
    setLesson(l ?? null);
    const links = await getLinksByNote(noteId);
    const qs = await Promise.all(links.map(lk => getQuestion(lk.questionId)));
    setQuestions(qs.filter(Boolean) as CoachQuestion[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, [noteId]);

  function startEdit() {
    if (!note) return;
    setEditText(note.originalText);
    setEditTopics(note.practiceTopics);
    setEditReminders(note.coachReminders);
    setEditError('');
    setEditing(true);
  }

  async function saveEdits() {
    if (!note) return;
    if (note.kind === 'regular' && !editText.trim()) {
      setEditError('Note text cannot be blank.');
      return;
    }
    if (note.kind === 'regular' && editText.trim() === '' && note.originalText) {
      setEditError('A blank edit cannot overwrite a saved regular note.');
      return;
    }
    setSaving(true);
    const updated: LessonNote = {
      ...note,
      originalText: editText,
      practiceTopics: editTopics,
      coachReminders: editReminders,
      updatedAt: now().getTime(),
    };
    await saveNote(updated);
    setNote(updated);
    setEditing(false);
    setSaving(false);
  }

  async function confirmDelete() {
    if (!note) return;
    await deleteNote(noteId);
    router.push('/notes');
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!note) return (
    <div className="page-content">
      <Link href="/notes" className="back-link">← Back to Lesson Notes</Link>
      <p style={{ color: '#cf222e' }}>Note not found.</p>
    </div>
  );

  if (showDelete) {
    return (
      <div className="page-content">
        <h1 className="page-title">Delete this note?</h1>
        <p style={{ color: '#57606a', marginBottom: 20 }}>This cannot be undone.</p>
        <button className="btn-secondary" onClick={() => setShowDelete(false)}>Keep note</button>
        <button className="btn-danger" onClick={confirmDelete}>Delete note</button>
      </div>
    );
  }

  return (
    <div className="page-content">
      <Link href="/notes" className="back-link">← Back to Lesson Notes</Link>

      {lesson && (
        <p style={{ color: '#57606a', fontSize: 13, marginBottom: 4 }}>
          {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
          {note.kind === 'cancelled' ? ' · Cancelled lesson note' : ''}
        </p>
      )}
      <h1 className="page-title">{note.practiceTopics || 'Lesson Note'}</h1>

      {editing ? (
        <div>
          {note.kind === 'regular' && (
            <div className="form-group">
              <label htmlFor="editText">Notes</label>
              <textarea id="editText" value={editText} onChange={e => setEditText(e.target.value)} rows={5} />
              {editError && <p className="field-error" role="alert">{editError}</p>}
            </div>
          )}
          <div className="form-group">
            <label htmlFor="editTopics">Practice topics</label>
            <textarea id="editTopics" value={editTopics} onChange={e => setEditTopics(e.target.value)} rows={2} />
          </div>
          <div className="form-group">
            <label htmlFor="editReminders">Coach reminders</label>
            <textarea id="editReminders" value={editReminders} onChange={e => setEditReminders(e.target.value)} rows={2} />
          </div>
          <button className="btn-primary" onClick={saveEdits} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          <button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
          <button className="btn-danger" onClick={() => { setEditing(false); setShowDelete(true); }}>Delete note</button>
        </div>
      ) : (
        <div>
          {note.originalText && (
            <div>
              <p className="section-title">Notes</p>
              <p style={{ fontSize: 15, lineHeight: 1.7 }}>{note.originalText}</p>
            </div>
          )}
          {note.practiceTopics && (
            <div>
              <p className="section-title">Practice topics</p>
              <p style={{ fontSize: 15 }}>{note.practiceTopics}</p>
            </div>
          )}
          {note.coachReminders && (
            <div>
              <p className="section-title">Coach reminders</p>
              <p style={{ fontSize: 15 }}>{note.coachReminders}</p>
            </div>
          )}

          {/* Questions linked to this note */}
          <p className="section-title">Questions</p>
          {questions.length === 0 ? (
            <p style={{ color: '#57606a', fontSize: 14 }}>No saved questions.</p>
          ) : (
            questions.map(q => (
              <div key={q.id} className="card">
                <p style={{ fontSize: 14 }}>{q.wording}</p>
                <span className={`status-badge status-${q.status}`}>{q.status.charAt(0).toUpperCase() + q.status.slice(1)}</span>
              </div>
            ))
          )}

          {/* Actions */}
          <div style={{ marginTop: 16 }}>
            <button className="btn-secondary" onClick={startEdit}>Edit</button>
            <Link href={`/questions/new?sourceNoteId=${noteId}`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
              Coach questions
            </Link>
            <Link href={`/notes/${noteId}/concept`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
              Find related concepts
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
