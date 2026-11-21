'use client';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getAllLessons, getAllNotes } from '@/lib/db';
import type { Lesson, LessonNote } from '@/lib/types';
import { effectiveLessonStatus, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { filterRecords, recordDateOptions, validDateFilter, validStatusFilter } from '@/lib/lesson-calendar';
import { safeReturn, withReturn } from '@/lib/navigation';
import { useLessonClock } from '@/lib/useLessonClock';
import WrappingSelect from '@/components/WrappingSelect';
import styles from './records.module.css';

const STATUS_OPTIONS = [
  { value: '', label: 'All lessons' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function RecordsContent() {
  const search = useSearchParams();
  const router = useRouter();
  const at = useLessonClock();
  const dateFilter = validDateFilter(search.get('date'));
  const statusFilter = validStatusFilter(search.get('status'));
  const origin = safeReturn(search.get('from'), '/calendar');
  const cameFromCalendar = search.has('from') && origin.split('?')[0] === '/calendar';
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  function recordsUrl(date: string, status: string) {
    const q = new URLSearchParams();
    if (date) q.set('date', date);
    if (status) q.set('status', status);
    if (cameFromCalendar) q.set('from', origin);
    return '/records' + (q.size ? '?' + q.toString() : '');
  }
  const currentUrl = recordsUrl(dateFilter, statusFilter);
  const pastLessonUrl = '/lessons/new?mode=past' + (dateFilter.length === 10 ? '&date=' + dateFilter : '');
  useEffect(() => {
    let active = true;
    Promise.all([getAllLessons(), getAllNotes()]).then(([l,n]) => {
      if (active) { setLessons(l); setNotes(n); setLoading(false); }
    }).catch(() => { if (active) { setLoading(false); setError(true); } });
    return () => { active = false; };
  }, []);

  const dateOptions = [{value: '', label: 'All dates'}, ...recordDateOptions(lessons, dateFilter)];
  const filtered = filterRecords(lessons, dateFilter, statusFilter, at);
  const dayIds = new Set(lessons.filter(l => l.date === dateFilter).map(l => l.id));
  const hasNotesOnDate = notes.some(n => dayIds.has(n.lessonId));

  return (
    <main className="page-content">
      {cameFromCalendar && <Link href={origin} className="back-link">Back to Calendar</Link>}
      <h1 className="page-title">Lesson Records</h1>
      <div className="action-stack">
        <Link href={withReturn('/lessons/new', currentUrl)} className="btn-primary">Schedule a lesson</Link>
        <Link href={withReturn(pastLessonUrl, currentUrl)} className="btn-secondary">Log a past lesson</Link>
      </div>

      <div className={styles.filters}>
        <div className="form-group">
          <label htmlFor="dateFilter">Date range</label>
          <WrappingSelect id="dateFilter" value={dateFilter} options={dateOptions}
            onChange={date => router.replace(recordsUrl(date, statusFilter), {scroll: false})} />
        </div>
        <div className="form-group">
          <label htmlFor="statusFilter">Status</label>
          <WrappingSelect id="statusFilter" value={statusFilter} options={STATUS_OPTIONS}
            onChange={status => router.replace(recordsUrl(dateFilter, status), {scroll: false})} />
        </div>
      </div>

      <div className={styles.historyLinks}>
        <Link href={withReturn("/records/cancellations", currentUrl)} className="btn-link">View cancellation history</Link>
        {hasNotesOnDate && <Link href={withReturn('/notes?date=' + dateFilter, currentUrl)} className="btn-link">View notes for this date</Link>}
      </div>

      {error ? <p role="alert">Could not load your lesson records.</p> : loading ? (
        <p>Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No lessons match these filters.</p>
      ) : (
        <ul role="list">
          {filtered.map(lesson => {
            const status = effectiveLessonStatus(lesson, at);
            return (
              <li key={lesson.id}>
                <Link className="record-row" href={withReturn(`/lessons/${lesson.id}`, currentUrl)}>
                  <h2 className="card-title">{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</h2>
                  <p className="meta">{lesson.coach} · {lesson.location}</p>
                  <span className={`status-badge status-${status}`}>{status.replace(/^./, char => char.toUpperCase())}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

export default function RecordsPage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <RecordsContent />
    </Suspense>
  );
}
