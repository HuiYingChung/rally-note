'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link, { useAppRouter } from '@/components/AppNavigation';
import { cancelLesson, getLesson, LessonCancellationConflict } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { effectiveLessonStatus, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { useLessonClock } from '@/lib/useLessonClock';
import { safeReturn } from '@/lib/navigation';
import WrappingSelect from '@/components/WrappingSelect';

function CancellationForm({ lessonId }: { lessonId: string }) {
  const router = useAppRouter();
  const params = useSearchParams();
  const record = '/lessons/' + encodeURIComponent(lessonId);
  const parent = safeReturn(params.get('from'), record);
  const recordUrl = parent.split('?')[0] === record ? parent : record;
  const at = useLessonClock();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    getLesson(lessonId).then(value => {
      if (current) setLesson(value ?? null);
    }).catch(() => {
      if (current) setError('Unable to load this lesson. Please try again.');
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [lessonId]);

  async function handleSave() {
    if (!lesson || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      await cancelLesson(lessonId, reason, undefined, lesson.updatedAt);
      router.push(recordUrl);
    } catch (cause) {
      if (cause instanceof LessonCancellationConflict) setLesson(cause.latest);
      setError(cause instanceof Error ? cause.message : 'Unable to save the cancellation. Please try again.');
      submitting.current = false;
      setSaving(false);
    }
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">Back to Lessons</Link>
      <p role="alert">{error || 'Lesson not found.'}</p>
    </div>
  );
  const status = effectiveLessonStatus(lesson, at);

  return (
    <main className="page-content">
      <Link href={recordUrl} className="back-link">Back to Lesson Record</Link>
      <h1 className="page-title">Record Cancellation</h1>
      <section className="card">
        <h2 className="card-title">{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</h2>
        <p className="meta">{lesson.coach} · {lesson.location}</p>
      </section>
      {status === 'scheduled' ? (
        <>
          <div className="form-group">
            <label htmlFor="reason">Reason (optional)</label>
            <WrappingSelect id="reason" value={reason} onChange={setReason} options={[
              { value: '', label: 'No specific reason' },
              { value: 'Scheduling conflict', label: 'Scheduling conflict' },
            ]} />
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="action-stack">
            <button className="btn-danger" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save cancellation'}
            </button>
            <Link href={recordUrl} className="btn-secondary">Keep lesson</Link>
          </div>
        </>
      ) : (
        <p>{status === 'cancelled' ? 'This lesson has already been cancelled.' : 'This lesson has already started.'}</p>
      )}
    </main>
  );
}

export default function CancelLessonPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  return <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}><CancellationForm key={lessonId} lessonId={lessonId} /></Suspense>;
}
