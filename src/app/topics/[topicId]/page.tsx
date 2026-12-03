'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from '@/components/AppNavigation';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { getAllLessons, getAllNotes } from '@/lib/db';
import { formatDisplayDate, formatDisplayTime, nextScheduledLesson } from '@/lib/clock';
import { noteDate } from '@/lib/noteViews';
import { useLessonClock } from '@/lib/useLessonClock';
import { learningTopics, noteMatchesTopic } from '@/lib/knowledge';
import { safeReturn, withReturn } from '@/lib/navigation';
import type { Lesson, LessonNote } from '@/lib/types';
import styles from '@/app/notes/note-layout.module.css';

function Topic() {
  const { topicId } = useParams<{ topicId: string }>();
  const path = usePathname();
  const params = useSearchParams();
  const at = useLessonClock();
  const current = path + (params.size ? '?' + params.toString() : '');
  const parent = safeReturn(params.get('from'), '/notes');
  const fromBrief = /^\/lessons\/[^/]+\/brief(?:\?|$)/.test(parent);
  const topic = learningTopics.find(t => t.id === topicId);
  const [data, setData] = useState<{ lessons: Lesson[]; notes: LessonNote[] }>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setError(false); setData(undefined);
    Promise.all([getAllLessons(), getAllNotes()]).then(([lessons, notes]) => {
      if (active) setData({ lessons, notes });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [topicId, revision]);

  const bookings = new Map(data?.lessons.map(l => [l.id, l]));
  const rows = (data?.notes || []).flatMap(note => {
    if (note.kind !== 'regular' || !noteMatchesTopic(note, topicId)) return [];
    const lesson = bookings.get(note.lessonId);
    const excerpt = note.originalText || note.acceptedTranscript || note.practiceTopics || note.coachReminders || note.aiSuggestions?.[0] || '';
    return [{ lesson, note, excerpt, date: noteDate(note, bookings) }];
  }).sort((a, b) => a.date.localeCompare(b.date) || (a.lesson?.time || '').localeCompare(b.lesson?.time || '') || a.note.createdAt - b.note.createdAt);
  const booking = nextScheduledLesson(data?.lessons || [], at);

  return <main className="page-content">
    <Link className="back-link" href={parent}>{fromBrief ? 'Back to Next Lesson Brief' : 'Back to Notes'}</Link>
    <h1 className="page-title">Learning Topic</h1>
    {!topic ? <p role="alert">Topic not found.</p> : <>
      <h2 className="section-title">{topic.title}</h2>
      {error ? <div role="alert"><span className="error-text">Could not load these lesson notes.</span>
        <button className="btn-secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>
      : !data ? <p role="status">Loading lesson notes…</p> : <>
        <p className={styles.meta}>{rows.length} source {rows.length === 1 ? 'note' : 'notes'} for this topic</p>
        {rows.length === 0 && <p className="empty-state">No lesson notes for this topic yet.</p>}
        {rows.map(({ lesson, note, excerpt, date }) => <article className={'card ' + styles.topicNote} key={note.id}>
          <h3>{formatDisplayDate(date)}{lesson && ' · ' + formatDisplayTime(lesson.time)}</h3>
          {excerpt && <p>{excerpt.length > 180 ? excerpt.slice(0, 177) + '…' : excerpt}</p>}
          <Link className="btn-secondary" href={withReturn('/notes/' + encodeURIComponent(note.id), current)}>
            Open {formatDisplayDate(date).replace(/^\w+, /, '').replace(/, \d{4}$/, '')} note
          </Link>
        </article>)}
        {booking && !fromBrief && <section className={'card ' + styles.topicNote}>
          <h3>{formatDisplayDate(booking.date)} · {formatDisplayTime(booking.time)}</h3>
          <Link className="btn-secondary" href={withReturn('/lessons/' + encodeURIComponent(booking.id) + '/brief', current)}>View next lesson brief</Link>
        </section>}
      </>}
    </>}
  </main>;
}

export default function TopicPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><Topic /></Suspense>;
}
