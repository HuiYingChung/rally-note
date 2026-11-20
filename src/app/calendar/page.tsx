'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getAllLessons, getAllNotes } from '@/lib/db';
import type { Lesson, LessonNote } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime, nextScheduledLesson, toLocalDate } from '@/lib/clock';
import { calendarDateDestination, validMonth } from '@/lib/lesson-calendar';
import { useLessonClock } from '@/lib/useLessonClock';
import { withReturn } from '@/lib/navigation';
import styles from './calendar.module.css';

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay(); // 0=Sun
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function CalendarContent() {
  const router = useRouter();
  const search = useSearchParams();
  const ref = useLessonClock();
  const today = toLocalDate(ref);
  const requestedMonth = search.get('month');
  const month = validMonth(requestedMonth) ? requestedMonth : today.slice(0, 7);
  const [viewYear, monthNumber] = month.split('-').map(Number);
  const viewMonth = monthNumber - 1;
  const calendarUrl = '/calendar?month=' + month;
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getAllLessons(), getAllNotes()]).then(([l, n]) => {
      if (active) { setLessons(l); setNotes(n); setReady(true); }
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, []);

  const noteLessonIds = new Set(notes.map(n => n.lessonId));
  const noteDates = new Set(lessons.filter(l => noteLessonIds.has(l.id)).map(l => l.date));
  const lessonDates = new Set(lessons.filter(l => l.status !== 'cancelled' || !noteDates.has(l.date)).map(l => l.date));
  const upcoming = nextScheduledLesson(lessons, ref);

  function moveMonth(offset: number) {
    const d = new Date(Date.UTC(viewYear, viewMonth + offset, 1));
    const value = d.toISOString().slice(0, 7);
    router.replace('/calendar?month=' + value, { scroll: false });
  }
  function handleDayClick(date: string) {
    const route = calendarDateDestination(date, lessons, notes);
    if (route) router.push(withReturn(route, calendarUrl));
  }

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth);
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });

  return (
    <main className="page-content">
      <h1 className="page-title">Calendar</h1>

      {loadError && <p role="alert">Could not load your lessons. Please reload to try again.</p>}
      <div className={styles.month}>
        <button type="button" className={styles.monthButton} aria-label="Previous month" onClick={() => moveMonth(-1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M12 1 2 8l10 7Z" />
          </svg>
        </button>
        <h2 className="section-title" aria-live="polite">{monthName}</h2>
        <button type="button" className={styles.monthButton} aria-label="Next month" onClick={() => moveMonth(1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="m4 1 10 7-10 7Z" />
          </svg>
        </button>
      </div>

      <div className={styles.grid}>
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
          <span key={d} className={styles.weekday}>{d}</span>
        ))}
      </div>

      <div className={styles.grid} role="group" aria-label={`Calendar for ${monthName}`}>
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const dk = dateKey(viewYear, viewMonth, day);
          const hasLesson = lessonDates.has(dk);
          const hasNote = noteDates.has(dk);
          const isToday = dk === today;
          const isClickable = hasLesson || hasNote;

          return (
            <button
              key={dk}
              onClick={() => isClickable && handleDayClick(dk)}
              className={styles.day}
              aria-label={`${dk}${hasLesson ? ', has lesson' : ''}${hasNote ? ', has note' : ''}`}
              aria-current={isToday ? 'date' : undefined}
              disabled={!ready || !isClickable}
            >
              {day}
              <span className={styles.markers} aria-hidden="true">
                {hasLesson && <span className={styles.lessonMark} />}
                {hasNote && <span className={styles.noteMark} />}
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.legend}>
        <span><i className={styles.lessonMark} aria-hidden="true" /> Lesson</span>
        <span><i className={styles.noteMark} aria-hidden="true" /> Note</span>
      </div>

      {!ready ? <p>{loadError ? '' : 'Loading…'}</p> : upcoming ? (
        <>
          <section className="card feature-card">
            <h2 className="section-title">Next lesson</h2>
            <p>{formatDisplayDate(upcoming.date)} · {formatDisplayTime(upcoming.time)}</p>
            <p className="meta">{upcoming.coach} · {upcoming.location}</p>
          </section>
          <div className="action-stack">
            <Link href={withReturn(`/lessons/${upcoming.id}/brief`, calendarUrl)} className="btn-primary">View practice focus and questions</Link>
            <Link href={withReturn('/notes/new', calendarUrl)} className="btn-secondary">Add notes to a past lesson</Link>
            <Link href={withReturn('/lessons/new', calendarUrl)} className="btn-secondary">Schedule a lesson</Link>
          </div>
        </>
      ) : (
        <>
          <p className="empty-state">No upcoming lessons.</p>
          <div className="action-stack">
            <Link href={withReturn('/notes/new', calendarUrl)} className="btn-secondary">Add notes to a past lesson</Link>
            <Link href={withReturn('/lessons/new', calendarUrl)} className="btn-primary">Schedule a lesson</Link>
          </div>
        </>
      )}
    </main>
  );
}

export default function CalendarPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><CalendarContent /></Suspense>;
}
