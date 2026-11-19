'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { getLesson, getNotesByLesson, getCancellationsByLesson } from '@/lib/db';
import type { Lesson, LessonNote, Cancellation } from '@/lib/types';
import { effectiveLessonStatus, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import { useLessonClock } from '@/lib/useLessonClock';

function LessonDetail() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const parent = safeReturn(useSearchParams().get('from'), '/records');
  const recordUrl = withReturn('/lessons/' + encodeURIComponent(lessonId), parent);
  const backLabel = returnLabel(parent);
  const at = useLessonClock();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    Promise.all([
      getLesson(lessonId),
      getNotesByLesson(lessonId),
      getCancellationsByLesson(lessonId),
    ]).then(([l, n, c]) => {
      if (!active) return;
      setLesson(l ?? null);
      setNotes(n);
      setCancellations(c);
      setLoading(false);
    }).catch(() => { if (active) { setLoadFailed(true); setLoading(false); } });
    return () => { active = false; };
  }, [lessonId]);

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (loadFailed || !lesson) return (
    <div className="page-content">
      <Link href={parent} className="back-link">{backLabel}</Link>
      <p style={{ color: '#cf222e' }}>{loadFailed ? 'Could not load the lesson.' : 'Lesson not found.'}</p>
    </div>
  );

  const status = effectiveLessonStatus(lesson, at);
  const statusClass = `status-badge status-${status}`;

  return (
    <div className="page-content">
      <Link href={parent} className="back-link">{backLabel}</Link>
      <h1 className="page-title">Lesson Record</h1>

      <div className="card">
        <p style={{ fontWeight: 700, fontSize: 17, marginBottom: 4 }}>
          {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
        </p>
        <p style={{ color: '#57606a', marginBottom: 6 }}>{lesson.coach} · {lesson.location}</p>
        <span className={statusClass}>{status.charAt(0).toUpperCase() + status.slice(1)}</span>
        {lesson.planNotes && (
          <p style={{ marginTop: 8, fontSize: 14 }}><strong>Plan notes:</strong> {lesson.planNotes}</p>
        )}
      </div>

      {/* Actions based on status */}
      {status === 'scheduled' && (
        <div>
          <Link href={withReturn(`/lessons/${lessonId}/reschedule`, recordUrl)} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Reschedule
          </Link>
          <Link href={withReturn(`/lessons/${lessonId}/cancel`, recordUrl)} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Record cancellation
          </Link>
          <Link href={withReturn(`/lessons/${lessonId}/brief`, recordUrl)} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            View practice focus and questions
          </Link>
        </div>
      )}

      {status === 'completed' && (
        <div>
          <Link href={withReturn(`/notes/new?lessonId=${lessonId}`, recordUrl)} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Add lesson note
          </Link>
        </div>
      )}

      {/* Notes */}
      {notes.length > 0 && (
        <div>
          <p className="section-title">Lesson notes</p>
          {notes.map(n => (
            <Link key={n.id} href={withReturn(`/notes/${n.id}`, recordUrl)} className="note-row">
              <p style={{ fontWeight: 600, fontSize: 14 }}>{n.practiceTopics || 'Note'}</p>
              <p style={{ color: '#57606a', fontSize: 13 }}>{n.originalText.slice(0, 100)}{n.originalText.length > 100 ? '…' : ''}</p>
            </Link>
          ))}
        </div>
      )}

      {/* Cancellation info */}
      {status === 'cancelled' && cancellations.length > 0 && (
        <div>
          <p className="section-title">Cancellation</p>
          {cancellations.map(c => (
            <div key={c.id} className="card">
              <p style={{ fontSize: 13 }}>Cancelled on {new Date(c.cancelledAt).toLocaleDateString()}</p>
              {c.reason && <p style={{ fontSize: 13 }}>Reason: {c.reason}</p>}
              {c.archiveNoteId && notes.some(n => n.id === c.archiveNoteId) && (
                <Link href={withReturn(`/notes/${c.archiveNoteId}`, recordUrl)} className="btn-link">View cancellation note</Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function LessonDetailPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><LessonDetail /></Suspense>;
}
