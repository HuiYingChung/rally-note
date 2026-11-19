'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { seedIfNeeded } from '@/lib/seed';
import { getAllLessons, getAllNotes } from '@/lib/db';
import type { Lesson, LessonNote } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime, now } from '@/lib/clock';

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay(); // 0=Sun
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function CalendarPage() {
  const router = useRouter();
  const ref = now();
  const [viewYear, setViewYear] = useState(ref.getFullYear());
  const [viewMonth, setViewMonth] = useState(ref.getMonth());
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    seedIfNeeded().then(() => {
      Promise.all([getAllLessons(), getAllNotes()]).then(([l, n]) => {
        setLessons(l);
        setNotes(n);
        setReady(true);
      });
    });
  }, []);

  // Build sets of dates
  const lessonDates = new Set(lessons.filter(l => l.status !== 'cancelled').map(l => l.date));
  const noteLessonIds = new Set(notes.map(n => n.lessonId));
  const noteDates = new Set(
    lessons.filter(l => noteLessonIds.has(l.id)).map(l => l.date)
  );

  // Next scheduled lesson
  const refMs = now().getTime();
  const upcoming = lessons
    .filter(l => l.status === 'scheduled')
    .filter(l => {
      const dt = new Date(`${l.date}T${l.time}:00`);
      return dt.getTime() > refMs;
    })
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0];

  function handleDayClick(date: string) {
    const dayLessons = lessons.filter(l => l.date === date && l.status !== 'cancelled');
    const dayNotes = notes.filter(n => {
      const lesson = lessons.find(l => l.id === n.lessonId);
      return lesson?.date === date;
    });
    if (dayLessons.length === 1 && dayNotes.length === 0) {
      router.push(`/lessons/${dayLessons[0].id}`);
    } else if (dayLessons.length > 1 || (dayLessons.length >= 1 && dayNotes.length > 0)) {
      router.push(`/records?date=${date}`);
    } else if (dayNotes.length > 0) {
      router.push(`/notes?date=${date}`);
    }
  }

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth);
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="page-content">
      <h1 className="page-title">Calendar</h1>

      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <button
          onClick={() => {
            if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
            else setViewMonth(m => m - 1);
          }}
          className="btn-secondary"
          style={{ width: 'auto', padding: '6px 16px' }}
          aria-label="Previous month"
        >
          ‹ Prev
        </button>
        <strong style={{ fontSize: 16 }}>{monthName}</strong>
        <button
          onClick={() => {
            if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
            else setViewMonth(m => m + 1);
          }}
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
          const isToday = dk === dateKey(ref.getFullYear(), ref.getMonth(), ref.getDate());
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
              disabled={!ready}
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
      {upcoming ? (
        <div className="card">
          <p className="section-title" style={{ margin: '0 0 6px' }}>Next lesson</p>
          <p style={{ fontWeight: 700, marginBottom: 2 }}>{formatDisplayDate(upcoming.date)} · {formatDisplayTime(upcoming.time)}</p>
          <p style={{ color: '#57606a', fontSize: 13, marginBottom: 8 }}>{upcoming.coach} · {upcoming.location}</p>
          <Link href={`/lessons/${upcoming.id}/brief`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            View practice focus and questions
          </Link>
          <Link href={`/notes/new`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Add notes to a past lesson
          </Link>
          <Link href={`/lessons/new`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Schedule a lesson
          </Link>
        </div>
      ) : (
        <div className="card">
          <p style={{ color: '#57606a', marginBottom: 10 }}>No upcoming lessons.</p>
          <Link href={`/notes/new`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Add notes to a past lesson
          </Link>
          <Link href={`/lessons/new`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', padding: '8px 0' }}>
            Schedule a lesson
          </Link>
        </div>
      )}
    </div>
  );
}
