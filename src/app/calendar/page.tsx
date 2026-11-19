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
    <div className="page-content">
      <h1 className="page-title">Calendar</h1>

      {loadError && <p role="alert">Could not load your lessons. Please reload to try again.</p>}
      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <button
          onClick={() => moveMonth(-1)}
          className="btn-secondary"
          style={{ width: 'auto', padding: '6px 16px' }}
          aria-label="Previous month"
        >
          ‹ Prev
        </button>
        <strong style={{ fontSize: 16 }}>{monthName}</strong>
        <button
          onClick={() => moveMonth(1)}
          className="btn-secondary"
          style={{ width: 'auto', padding: '6px 16px' }}
          aria-label="Next month"
        >
          Next ›
        </button>
      </div>

      {/* Day-of-week headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 11, color: '#57606a', fontWeight: 600, padding: '2px 0' }}>{d}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }} role="grid" aria-label={`Calendar for ${monthName}`}>
        {/* Empty cells before first day */}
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
              style={{
                padding: '6px 2px',
                textAlign: 'center',
                borderRadius: 6,
                border: isToday ? '2px solid #3b82d4' : '1px solid transparent',
                background: isClickable ? '#f7f8fa' : 'transparent',
                cursor: isClickable ? 'pointer' : 'default',
                fontWeight: isToday ? 700 : 400,
                fontSize: 14,
                position: 'relative',
              }}
              aria-label={`${dk}${hasLesson ? ', has lesson' : ''}${hasNote ? ', has note' : ''}`}
              disabled={!ready || !isClickable}
            >
              {day}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 2 }}>
                {hasLesson && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#1f2328', display: 'inline-block' }} aria-hidden="true" />}
                {hasNote && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#3b82d4', display: 'inline-block' }} aria-hidden="true" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 16, marginTop: 8, marginBottom: 20, fontSize: 12, color: '#57606a' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#1f2328', display: 'inline-block' }} />
          Lesson
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#3b82d4', display: 'inline-block' }} />
          Note
        </span>
      </div>

      {/* Next lesson card */}
      {!ready ? <p>{loadError ? '' : 'Loading…'}</p> : upcoming ? (
        <div className="card">
          <p className="section-title" style={{ margin: '0 0 6px' }}>Next lesson</p>
          <p style={{ fontWeight: 700, marginBottom: 2 }}>{formatDisplayDate(upcoming.date)} · {formatDisplayTime(upcoming.time)}</p>
          <p style={{ color: '#57606a', fontSize: 13, marginBottom: 8 }}>{upcoming.coach} · {upcoming.location}</p>
          <Link href={withReturn(`/lessons/${upcoming.id}/brief`, calendarUrl)} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            View practice focus and questions
          </Link>
          <Link href={withReturn('/notes/new', calendarUrl)} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Add notes to a past lesson
          </Link>
          <Link href={withReturn('/lessons/new', calendarUrl)} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Schedule a lesson
          </Link>
        </div>
      ) : (
        <div className="card">
          <p style={{ color: '#57606a', marginBottom: 10 }}>No upcoming lessons.</p>
          <Link href={withReturn('/notes/new', calendarUrl)} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Add notes to a past lesson
          </Link>
          <Link href={withReturn('/lessons/new', calendarUrl)} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Schedule a lesson
          </Link>
        </div>
      )}
    </div>
  );
}

export default function CalendarPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><CalendarContent /></Suspense>;
}
