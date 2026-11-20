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
      <p className="field-error" role="alert">{loadFailed ? 'Could not load the lesson.' : 'Lesson not found.'}</p>
    </div>
  );

  const status = effectiveLessonStatus(lesson, at);
  const statusClass = `status-badge status-${status}`;

  return (
    <main className="page-content">
      <Link href={parent} className="back-link">{backLabel}</Link>
      <h1 className="page-title">Lesson Record</h1>

      <section className="card feature-card">
        <h2 className="card-title">
          {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
        </h2>
        <p className="meta">{lesson.coach} · {lesson.location}</p>
        <span className={statusClass}>{status.charAt(0).toUpperCase() + status.slice(1)}</span>
        {lesson.planNotes && (
          <p><strong>Plan notes:</strong> {lesson.planNotes}</p>
        )}
      </section>

      {/* Actions based on status */}
      {status === 'scheduled' && (
        <div className="action-stack">
          <Link href={withReturn(`/lessons/${lessonId}/brief`, recordUrl)} className="btn-primary">
            View practice focus and questions
          </Link>
          <Link href={withReturn(`/lessons/${lessonId}/reschedule`, recordUrl)} className="btn-secondary">
            Reschedule
          </Link>
          <Link href={withReturn(`/lessons/${lessonId}/cancel`, recordUrl)} className="btn-secondary">
            Record cancellation
          </Link>
        </div>
      )}

      {status === 'completed' && (
        <div className="action-stack">
          <Link href={withReturn(`/notes/new?lessonId=${lessonId}`, recordUrl)} className="btn-primary">
            Add lesson note
          </Link>
        </div>
      )}

      {/* Notes */}
      {notes.length > 0 && (
        <section>
          <h2 className="section-title">Lesson notes</h2>
          {notes.map(n => (
            <Link key={n.id} href={withReturn(`/notes/${n.id}`, recordUrl)} className="note-row">
              <h3 className="card-title">{n.practiceTopics || 'Note'}</h3>
              <p>{n.originalText.slice(0, 100)}{n.originalText.length > 100 ? '…' : ''}</p>
            </Link>
          ))}
        </section>
      )}

      {/* Cancellation info */}
      {status === 'cancelled' && cancellations.length > 0 && (
        <section>
          <h2 className="section-title">Cancellation</h2>
          {cancellations.map(c => (
            <div key={c.id} className="card">
              <p className="meta">Cancelled on {new Date(c.cancelledAt).toLocaleDateString()}</p>
              {c.reason && <p>Reason: {c.reason}</p>}
              {c.archiveNoteId && notes.some(n => n.id === c.archiveNoteId) && (
                <Link href={withReturn(`/notes/${c.archiveNoteId}`, recordUrl)} className="btn-link">View cancellation note</Link>
              )}
            </div>
          ))}
        </section>
      )}
    </main>
  );
}

export default function LessonDetailPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><LessonDetail /></Suspense>;
}
