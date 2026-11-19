'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getLesson, getAllNotes, getAllQuestions, getLinksByNote, getNote } from '@/lib/db';
import type { Lesson, LessonNote, CoachQuestion } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

export default function BriefPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [sourceNotes, setSourceNotes] = useState<LessonNote[]>([]);
  const [openQuestions, setOpenQuestions] = useState<CoachQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [briefFocus, setBriefFocus] = useState('');
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState('');

  useEffect(() => {
    async function load() {
      const l = await getLesson(lessonId);
      setLesson(l ?? null);

      // Find relevant notes (notes with topic doublesdefence/switching)
      const allNotes = await getAllNotes();
      const relevant = allNotes.filter(n =>
        n.topicIds.includes('topic-doublesdefence') ||
        n.practiceTopics.toLowerCase().includes('double') ||
        n.practiceTopics.toLowerCase().includes('lift') ||
        n.practiceTopics.toLowerCase().includes('defence')
      );
      setSourceNotes(relevant);

      // Open questions targeting this lesson
      const allQ = await getAllQuestions();
      const targeted = allQ.filter(q =>
        q.status === 'open' && q.listVisible &&
        (q.targetLessonId === lessonId || !q.targetLessonId)
      );
      setOpenQuestions(targeted);
      setLoading(false);
    }
    load();
  }, [lessonId]);

  async function generateBrief() {
    if (!lesson) return;
    setBriefLoading(true);
    setBriefError('');
    try {
      const excerpts = sourceNotes.map(n => ({ id: n.id, text: n.originalText }));
      const res = await fetch('/api/lessons/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetDate: lesson.date, noteExcerpts: excerpts }),
      });
      const data = await res.json();
      if (data.focus) {
        setBriefFocus(data.focus);
      } else {
        setBriefError('Could not generate brief. Please try again.');
      }
    } catch {
      setBriefError('Network error generating brief.');
    } finally {
      setBriefLoading(false);
    }
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/calendar" className="back-link">← Back to Calendar</Link>
      <p style={{ color: '#cf222e' }}>Lesson not found.</p>
    </div>
  );

  return (
    <div className="page-content">
      <Link href={`/lessons/${lessonId}`} className="back-link">← Back to Lesson Record</Link>
      <h1 className="page-title">Next Lesson Brief</h1>

      <div className="card">
        <p style={{ fontWeight: 700 }}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>
        <p style={{ color: '#57606a', fontSize: 13 }}>{lesson.coach} · {lesson.location}</p>
        {lesson.planNotes && <p style={{ marginTop: 6, fontSize: 14 }}>{lesson.planNotes}</p>}
      </div>

      {/* Practice focus */}
      <p className="section-title">Practice focus</p>
      {briefFocus ? (
        <div className="card">
          <p style={{ fontSize: 15 }}>{briefFocus}</p>
        </div>
      ) : (
        <div>
          <button className="btn-secondary" onClick={generateBrief} disabled={briefLoading} style={{ width: 'auto', padding: '8px 16px' }}>
            {briefLoading ? 'Generating…' : 'Generate practice focus'}
          </button>
          {briefError && <p className="field-error" role="alert">{briefError}</p>}
        </div>
      )}

      {/* Supporting notes */}
      {sourceNotes.length > 0 && (
        <div>
          <p className="section-title">Supporting notes</p>
          {sourceNotes.map(n => (
            <div key={n.id} className="card" style={{ fontSize: 14 }}>
              <p style={{ fontWeight: 600, marginBottom: 4 }}>{n.practiceTopics}</p>
              <p style={{ color: '#57606a' }}>{n.originalText.slice(0, 120)}{n.originalText.length > 120 ? '…' : ''}</p>
              <Link href={`/notes/${n.id}`} className="btn-link" style={{ display: 'inline-block', marginTop: 4 }}>View note</Link>
            </div>
          ))}
        </div>
      )}

      {/* Open questions */}
      {openQuestions.length > 0 && (
        <div>
          <p className="section-title">Open questions for this lesson</p>
          {openQuestions.map(q => (
            <div key={q.id} className="card">
              <p style={{ fontSize: 14 }}>{q.wording}</p>
              <span className="status-badge status-open">Open</span>
            </div>
          ))}
        </div>
      )}

      {openQuestions.length === 0 && sourceNotes.length === 0 && (
        <p className="empty-state">No supporting notes or questions yet.</p>
      )}
    </div>
  );
}
