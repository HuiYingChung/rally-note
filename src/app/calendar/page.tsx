'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from '@/components/AppNavigation';
import PagerButton from '@/components/PagerButton';
import { getAllLessons, getAllNotes } from '@/lib/db';
import type { Lesson, LessonNote } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime, nextScheduledLesson, toLocalDate } from '@/lib/clock';
import { calendarDays, validMonth } from '@/lib/lesson-calendar';
import { isCalendarDate, monthDays, shiftMonth } from '@/lib/noteViews';
import { answerPreviews, getSavedAnswerLinks } from '@/lib/question-store';
import { useLessonClock } from '@/lib/useLessonClock';
import { withReturn } from '@/lib/navigation';
import DateRecords from './DateRecords';
import styles from './calendar.module.css';

function CompletionMark({ multiple = false }: { multiple?: boolean }) {
  return <span className={styles.completionMark} aria-hidden="true">
    <i className={styles.completedMark} />
    {multiple && <i className={styles.completedMark} />}
  </span>;
}

function NoteMark() {
  return <svg className={styles.noteMark} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
    <path fillRule="evenodd" d="M2 1h2v14H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Zm3 0h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5V1Zm2 4v1.5h6V5H7Zm0 3.5V10h4V8.5H7Z" />
  </svg>;
}

function CalendarContent() {
  const search = useSearchParams();
  const ref = useLessonClock();
  const today = toLocalDate(ref);
  const selected = search.get('date') ?? '';
  const requestedMonth = search.get('month');
  const month = validMonth(requestedMonth) ? requestedMonth : today.slice(0, 7);
  const calendarUrl = '/calendar?month=' + month;
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [previews, setPreviews] = useState(new Map<string, string>());
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('cleared') === '1') {
      setCleared(true);
      window.history.replaceState(null, '', '/calendar');
    }
  }, []);

  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const [savedLessons, savedNotes, links] = await Promise.all([getAllLessons(), getAllNotes(),
          isCalendarDate(selected) ? getSavedAnswerLinks() : []]);
        if (current !== revision) return;
        setLessons(savedLessons); setNotes(savedNotes); setPreviews(answerPreviews(links)); setReady(true); setLoadError(false);
      } catch { if (current === revision) setLoadError(true); }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      revision++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [selected, month]);

  const records = calendarDays(lessons, notes, ref);
  const loadMessage = loadError ? <p role="alert">Could not load your calendar. Please reload to try again.</p> :
    !ready ? <p>Loading…</p> : null;
  if (isCalendarDate(selected)) {
    const dayUrl = '/calendar?date=' + selected;
    return <main className="page-content">
      <Link href={'/calendar?month=' + selected.slice(0, 7)} className="back-link">Back to Calendar</Link>
      <h1 className="page-title">{formatDisplayDate(selected)}</h1>
      <div className="action-stack" role="group" aria-label="Add to this date">
        <Link href={withReturn('/notes/new?date=' + selected, dayUrl)} className="btn-primary">Create a Note</Link>
        <Link href={withReturn('/lessons/new?date=' + selected, dayUrl)} className="btn-secondary">Add a Lesson</Link>
      </div>
      {loadMessage || <DateRecords day={records.get(selected)} dayUrl={dayUrl} at={ref} previews={previews} />}
    </main>;
  }

  const upcoming = nextScheduledLesson(lessons, ref);
  const { days, firstWeekday } = monthDays(month);
  const monthName = new Date(month + '-01T12:00Z').toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  function moveMonth(offset: number) {
    window.history.replaceState(null, '', '/calendar?month=' + shiftMonth(month, offset));
  }
  return (
    <main className="page-content">
      <div className={styles.pageHeading}>
        <h1 className="page-title">Calendar</h1>
        <Link className="btn-link" href={withReturn('/settings', calendarUrl)}>Settings</Link>
      </div>
      {cleared && <p role="status">All RallyNote data cleared.</p>}
      <div className={styles.month}>
        <PagerButton direction="previous" label="Previous month" onClick={() => moveMonth(-1)} />
        <h2 className="section-title" aria-live="polite">{monthName}</h2>
        <PagerButton direction="next" label="Next month" onClick={() => moveMonth(1)} />
      </div>
      <div className={styles.grid}>
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => <span key={d} className={styles.weekday}>{d}</span>)}
      </div>
      <div className={styles.grid} role="group" aria-label={`Calendar for ${monthName}`}>
        {Array.from({ length: firstWeekday }, (_, i) => <div key={i} />)}
        {days.map(date => {
          const day = records.get(date);
          const completed = day?.completed ?? 0;
          const scheduled = (day?.lessons.length ?? 0) - completed;
          const noteCount = day?.notes.length ?? 0;
          const label = [Number(date.slice(8)), formatDisplayDate(date), completed && `${completed} completed ${completed === 1 ? 'lesson' : 'lessons'}`,
            scheduled && `${scheduled} scheduled ${scheduled === 1 ? 'lesson' : 'lessons'}`,
            noteCount && `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`].filter(Boolean).join(', ');
          const fill = completed > 0 ? styles.completed : '';
          return <Link key={date} href={'/calendar?date=' + date} prefetch={false}
            className={styles.day + ' ' + fill} aria-label={label} aria-current={date === today ? 'date' : undefined}>
            {Number(date.slice(8))}
            <span className={styles.markers} aria-hidden="true">
              {completed > 0 && <CompletionMark multiple={completed > 1} />}
              {scheduled > 0 && <i className={styles.scheduledMark} />}
              {noteCount > 0 && <NoteMark />}
            </span>
          </Link>;
        })}
      </div>
      <div className={styles.legend}>
        <span><i className={styles.scheduledMark} aria-hidden="true" /> Scheduled</span>
        <span><CompletionMark /> Completed</span>
        <span><CompletionMark multiple /> 2+ completed</span>
        <span><NoteMark /> Note</span>
      </div>
      {loadMessage || (upcoming ? (
        <section className="card feature-card">
          <h2 className="section-title">Next lesson</h2>
          <p>{formatDisplayDate(upcoming.date)} · {formatDisplayTime(upcoming.time)}</p>
          <p className="meta">{upcoming.coach} · {upcoming.location}</p>
        </section>
      ) : <p className="empty-state">No upcoming lessons.</p>)}
      <div className="action-stack">
        <Link href={withReturn('/lessons/new', calendarUrl)} className="btn-primary">Add a Lesson</Link>
        <Link href={withReturn('/notes/new', calendarUrl)} className="btn-secondary">Create a Note</Link>
      </div>
    </main>
  );
}

export default function CalendarPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><CalendarContent /></Suspense>;
}
