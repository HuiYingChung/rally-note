'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { saveLesson } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { lessonStartMs, now, TIMEZONE, todayLocal } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import { isCalendarDate } from '@/lib/noteViews';

function uid() {
  return `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function NewLessonForm() {
  const router = useRouter();
  const params = useSearchParams();
  const loggingPast = params.get('mode') === 'past';
  const origin = safeReturn(params.get('from'), loggingPast ? '/records' : '/calendar');
  const [date, setDate] = useState(() => {
    const preset = params.get('date') ?? '';
    return loggingPast && isCalendarDate(preset) && preset <= todayLocal() ? preset : '';
  });
  const [time, setTime] = useState('');
  const [coach, setCoach] = useState('');
  const [location, setLocation] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const errs: Record<string, string> = {};
    const ts = now().getTime();
    if (!date.trim()) errs.date = 'Date is required.';
    if (!time.trim()) errs.time = 'Time is required.';
    if (date && time) {
      const start = lessonStartMs({ date, time, timezone: TIMEZONE });
      if (!Number.isFinite(start)) errs.time = 'Choose a valid local lesson time.';
      else if (loggingPast && start > ts) errs.time = 'Choose a lesson date and time that has already passed.';
    }
    if (!coach.trim()) errs.coach = 'Coach is required.';
    if (!location.trim()) errs.location = 'Location is required.';
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSaving(true);
    const lesson: Lesson = {
      id: uid(),
      date: date.trim(),
      time: time.trim(),
      timezone: TIMEZONE,
      coach: coach.trim(),
      location: location.trim(),
      planNotes: loggingPast ? undefined : planNotes.trim() || undefined,
      status: loggingPast ? 'completed' : 'scheduled',
      createdAt: ts,
      updatedAt: ts,
    };
    try {
      await saveLesson(lesson);
      router.push(loggingPast ? withReturn('/lessons/' + lesson.id, origin) : origin);
    } catch {
      setErrors({ form: 'Could not save this lesson. Your entries are still here.' });
      setSaving(false);
    }
  }

  function field(id: string) {
    return errors[id] ? (
      <p className="field-error" role="alert">{errors[id]}</p>
    ) : null;
  }

  return (
    <main className="page-content">
      <Link href={origin} className="back-link">{returnLabel(origin)}</Link>
      <h1 className="page-title">{loggingPast ? 'Log a past lesson' : 'Create New Lesson Plan'}</h1>
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="date">Date</label>
          <input id="date" type="date" value={date} max={loggingPast ? todayLocal() : undefined} onChange={e => setDate(e.target.value)} aria-required="true" />
          {field('date')}
        </div>
        <div className="form-group">
          <label htmlFor="time">Time</label>
          <input id="time" type="time" value={time} onChange={e => setTime(e.target.value)} aria-required="true" />
          {field('time')}
        </div>
        <div className="form-group">
          <label htmlFor="coach">Coach</label>
          <input id="coach" type="text" value={coach} onChange={e => setCoach(e.target.value)} placeholder="Coach name" aria-required="true" />
          {field('coach')}
        </div>
        <div className="form-group">
          <label htmlFor="location">Location</label>
          <input id="location" type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="Court / venue" aria-required="true" />
          {field('location')}
        </div>
        {!loggingPast && <div className="form-group">
          <label htmlFor="planNotes">Plan notes (optional)</label>
          <textarea id="planNotes" value={planNotes} onChange={e => setPlanNotes(e.target.value)} rows={3} placeholder="Any focus or goals for this lesson…" />
        </div>}
        {field("form")}
        <div className="action-stack">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : loggingPast ? 'Save lesson' : 'Save plan'}
          </button>
          <Link href={origin} className="btn-secondary">Cancel</Link>
        </div>
      </form>
    </main>
  );
}

export default function NewLessonPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NewLessonForm /></Suspense>;
}
