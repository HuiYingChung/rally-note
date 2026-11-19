'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { saveLesson } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { now } from '@/lib/clock';

function uid() {
  return `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function NewLessonPage() {
  const router = useRouter();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [coach, setCoach] = useState('');
  const [location, setLocation] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!date.trim()) errs.date = 'Date is required.';
    if (!time.trim()) errs.time = 'Time is required.';
    if (!coach.trim()) errs.coach = 'Coach is required.';
    if (!location.trim()) errs.location = 'Location is required.';
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSaving(true);
    const ts = now().getTime();
    const lesson: Lesson = {
      id: uid(),
      date: date.trim(),
      time: time.trim(),
      timezone: 'America/Chicago',
      coach: coach.trim(),
      location: location.trim(),
      planNotes: planNotes.trim() || undefined,
      status: 'scheduled',
      createdAt: ts,
      updatedAt: ts,
    };
    await saveLesson(lesson);
    router.push('/calendar');
  }

  function field(id: string) {
    return errors[id] ? (
      <p className="field-error" role="alert">{errors[id]}</p>
    ) : null;
  }

  return (
    <div className="page-content">
      <Link href="/calendar" className="back-link">← Back to Calendar</Link>
      <h1 className="page-title">Create New Lesson Plan</h1>
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="date">Date</label>
          <input id="date" type="date" value={date} onChange={e => setDate(e.target.value)} aria-required="true" />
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
        <div className="form-group">
          <label htmlFor="planNotes">Plan notes (optional)</label>
          <textarea id="planNotes" value={planNotes} onChange={e => setPlanNotes(e.target.value)} rows={3} placeholder="Any focus or goals for this lesson…" />
        </div>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save plan'}
        </button>
        <Link href="/calendar" className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
          Cancel
        </Link>
      </form>
    </div>
  );
}
