'use client';
import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { getLesson, saveLesson } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { now } from '@/lib/clock';

export default function ReschedulePage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const router = useRouter();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [coach, setCoach] = useState('');
  const [location, setLocation] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getLesson(lessonId).then(l => {
      if (l) {
        setLesson(l);
        setDate(l.date);
        setTime(l.time);
        setCoach(l.coach);
        setLocation(l.location);
        setPlanNotes(l.planNotes ?? '');
      }
      setLoading(false);
    });
  }, [lessonId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!date.trim()) errs.date = 'Date is required.';
    if (!time.trim()) errs.time = 'Time is required.';
    if (!coach.trim()) errs.coach = 'Coach is required.';
    if (!location.trim()) errs.location = 'Location is required.';
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    if (!lesson) return;
    setSaving(true);
    const updated: Lesson = {
      ...lesson,
      date: date.trim(),
      time: time.trim(),
      coach: coach.trim(),
      location: location.trim(),
      planNotes: planNotes.trim() || undefined,
      updatedAt: now().getTime(),
    };
    await saveLesson(updated);
    router.push(`/lessons/${lessonId}`);
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">← Back to Lesson Records</Link>
      <p style={{ color: '#cf222e' }}>Lesson not found.</p>
    </div>
  );

  function field(id: string) {
    return errors[id] ? <p className="field-error" role="alert">{errors[id]}</p> : null;
  }

  return (
    <div className="page-content">
      <Link href={`/lessons/${lessonId}`} className="back-link">← Back to Lesson Record</Link>
      <h1 className="page-title">Reschedule Lesson</h1>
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
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        <Link href={`/lessons/${lessonId}`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
          Cancel
        </Link>
      </form>
    </div>
  );
}
