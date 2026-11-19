'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getLesson } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { effectiveLessonStatus, lessonStartMs, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { rescheduleLesson } from '@/lib/lesson-updates';
import { safeReturn } from '@/lib/navigation';
import { useLessonClock } from '@/lib/useLessonClock';

function RescheduleForm() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const router = useRouter();
  const recordUrl = safeReturn(useSearchParams().get('from'), '/lessons/' + encodeURIComponent(lessonId));
  const at = useLessonClock();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [coach, setCoach] = useState('');
  const [location, setLocation] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    getLesson(lessonId).then(l => {
      if (!active) return;
      if (l) {
        setLesson(l);
        setDate(l.date);
        setTime(l.time);
        setCoach(l.coach);
        setLocation(l.location);
        setPlanNotes(l.planNotes ?? '');
      }
      setLoading(false);
    }).catch(() => { if (active) { setLoadFailed(true); setLoading(false); } });
    return () => { active = false; };
  }, [lessonId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lesson || saving) return;
    const errs: Record<string, string> = {};
    if (!date.trim()) errs.date = 'Date is required.';
    if (!time.trim()) errs.time = 'Time is required.';
    if (date && time && !Number.isFinite(lessonStartMs({date, time, timezone: lesson.timezone}))) errs.time = 'Choose a valid local lesson time.';
    if (!coach.trim()) errs.coach = 'Coach is required.';
    if (!location.trim()) errs.location = 'Location is required.';
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setSaving(true);
    try {
      await rescheduleLesson(lesson.id, lesson.updatedAt, {
        date: date.trim(), time: time.trim(), coach: coach.trim(), location: location.trim(),
        planNotes: planNotes.trim() || undefined,
      });
      router.push(recordUrl);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : 'Could not save the changes.' });
      setSaving(false);
    }
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (loadFailed || !lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">Back to Lesson Records</Link>
      <p style={{ color: '#cf222e' }}>{loadFailed ? 'Could not load the lesson.' : 'Lesson not found.'}</p>
    </div>
  );

  if (effectiveLessonStatus(lesson, at) !== 'scheduled') return <div className="page-content">
    <Link href={recordUrl} className="back-link">Back to Lesson Record</Link><p>This lesson can no longer be rescheduled.</p>
  </div>;

  function field(id: string) {
    return errors[id] ? <p className="field-error" role="alert">{errors[id]}</p> : null;
  }

  return (
    <div className="page-content">
      <Link href={recordUrl} className="back-link">Back to Lesson Record</Link>
      <h1 className="page-title">Reschedule Lesson</h1>
      <p>Current lesson: {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="date">Date</label>
          <input id="date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          {field('date')}
        </div>
        <div className="form-group">
          <label htmlFor="time">Time</label>
          <input id="time" type="time" value={time} onChange={e => setTime(e.target.value)} />
          {field('time')}
        </div>
        <div className="form-group">
          <label htmlFor="coach">Coach</label>
          <input id="coach" type="text" value={coach} onChange={e => setCoach(e.target.value)} />
          {field('coach')}
        </div>
        <div className="form-group">
          <label htmlFor="location">Location</label>
          <input id="location" type="text" value={location} onChange={e => setLocation(e.target.value)} />
          {field('location')}
        </div>
        <div className="form-group">
          <label htmlFor="planNotes">Plan notes (optional)</label>
          <textarea id="planNotes" value={planNotes} onChange={e => setPlanNotes(e.target.value)} rows={3} />
        </div>
        {field("form")}
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        <Link href={recordUrl} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
          Cancel
        </Link>
      </form>
    </div>
  );
}

export default function ReschedulePage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><RescheduleForm /></Suspense>;
}
