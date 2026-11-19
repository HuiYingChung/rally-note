'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getLesson, getNotesByLesson, getCancellationsByLesson } from '@/lib/db';
import type { Lesson, LessonNote, Cancellation } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

export default function LessonDetailPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getLesson(lessonId),
      getNotesByLesson(lessonId),
      getCancellationsByLesson(lessonId),
    ]).then(([l, n, c]) => {
      setLesson(l ?? null);
      setNotes(n);
      setCancellations(c);
      setLoading(false);
    });
  }, [lessonId]);

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">← Back to Lesson Records</Link>
      <p style={{ color: '#cf222e' }}>Lesson not found.</p>
    </div>
  );

  const statusClass = `status-badge status-${lesson.status}`;

  return (
    <div className="page-content">
      <Link href="/records" className="back-link">← Back to Lesson Records</Link>
      <h1 className="page-title">Lesson Record</h1>

      <div className="card">
        <p style={{ fontWeight: 700, fontSize: 17, marginBottom: 4 }}>
          {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
        </p>
        <p style={{ color: '#57606a', marginBottom: 6 }}>{lesson.coach} · {lesson.location}</p>
        <span className={statusClass}>{lesson.status.charAt(0).toUpperCase() + lesson.status.slice(1)}</span>
        {lesson.planNotes && (
          <p style={{ marginTop: 8, fontSize: 14 }}><strong>Plan notes:</strong> {lesson.planNotes}</p>
        )}
      </div>

      {/* Actions based on status */}
      {lesson.status === 'scheduled' && (
        <div>
          <Link href={`/lessons/${lessonId}/reschedule`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Reschedule
          </Link>
          <Link href={`/lessons/${lessonId}/cancel`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Record cancellation
          </Link>
          <Link href={`/lessons/${lessonId}/brief`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            View practice focus and questions
          </Link>
        </div>
      )}

      {lesson.status === 'completed' && (
        <div>
          <Link href={`/notes/new?lessonId=${lessonId}`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Add lesson note
          </Link>
        </div>
      )}

      {/* Notes */}
      {notes.length > 0 && (
        <div>
          <p className="section-title">Lesson notes</p>
          {notes.map(n => (
            <Link key={n.id} href={`/notes/${n.id}`} className="note-row">
              <p style={{ fontWeight: 600, fontSize: 14 }}>{n.practiceTopics || 'Note'}</p>
              <p style={{ color: '#57606a', fontSize: 13 }}>{n.originalText.slice(0, 100)}{n.originalText.length > 100 ? '…' : ''}</p>
            </Link>
          ))}
        </div>
      )}

      {/* Cancellation info */}
      {lesson.status === 'cancelled' && cancellations.length > 0 && (
        <div>
          <p className="section-title">Cancellation</p>
          {cancellations.map(c => (
            <div key={c.id} className="card">
              <p style={{ fontSize: 13 }}>Cancelled on {new Date(c.cancelledAt).toLocaleDateString()}</p>
              {c.reason && <p style={{ fontSize: 13 }}>Reason: {c.reason}</p>}
              {c.archiveNoteId && (
                <Link href={`/notes/${c.archiveNoteId}`} className="btn-link">View cancellation note</Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
