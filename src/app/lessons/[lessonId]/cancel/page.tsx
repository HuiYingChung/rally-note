'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { cancelLesson, getLesson } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { effectiveLessonStatus, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { useLessonClock } from '@/lib/useLessonClock';
import { safeReturn } from '@/lib/navigation';

function CancellationForm() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const router = useRouter();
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
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      await cancelLesson(lessonId, reason);
      router.push(recordUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the cancellation. Please try again.');
      submitting.current = false;
      setSaving(false);
    }
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">Back to Lesson Records</Link>
      <p role="alert">{error || 'Lesson not found.'}</p>
    </div>
  );
  const status = effectiveLessonStatus(lesson, at);

  return (
    <div className="page-content">
      <Link href={recordUrl} className="back-link">Back to Lesson Record</Link>
      <h1 className="page-title">Record Cancellation</h1>
      <div className="card">
        <p style={{ fontWeight: 600 }}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>
        <p style={{ color: '#57606a', fontSize: 13 }}>{lesson.coach} · {lesson.location}</p>
      </div>
      {status === 'scheduled' ? (
        <>
          <div className="form-group">
            <label htmlFor="reason">Reason (optional)</label>
            <select id="reason" value={reason} onChange={event => setReason(event.target.value)}>
              <option value="">No specific reason</option>
              <option value="Scheduling conflict">Scheduling conflict</option>
            </select>
          </div>
          {error && <p role="alert">{error}</p>}
          <button className="btn-danger" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save cancellation'}
          </button>
          <Link href={recordUrl} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
            Keep lesson
          </Link>
        </>
      ) : (
        <p>{status === 'cancelled' ? 'This lesson has already been cancelled.' : 'This lesson has already started.'}</p>
      )}
    </div>
  );
}

export default function CancelLessonPage() {
  return <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}><CancellationForm /></Suspense>;
}
