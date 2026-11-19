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
    <div className="page-content">
      {cameFromCalendar && <Link href={origin} className="back-link">Back to Calendar</Link>}
      <h1 className="page-title">Lesson Records</h1>

      {/* Filters */}
      <div className="form-group">
        <label htmlFor="dateFilter">Date range</label>
        <select id="dateFilter" value={dateFilter} onChange={e => router.replace(recordsUrl(e.target.value, statusFilter), {scroll: false})}>
          {dateOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="statusFilter">Status</label>
        <select id="statusFilter" value={statusFilter} onChange={e => router.replace(recordsUrl(dateFilter, e.target.value), {scroll: false})}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div style={{ marginBottom: 8 }}>
        <Link href={withReturn("/records/cancellations", currentUrl)} className="btn-link">View cancellation history</Link>
      </div>

      {hasNotesOnDate && <Link href={withReturn('/notes?date=' + dateFilter, currentUrl)} className="btn-link">View notes for this date</Link>}
      {error ? <p role="alert">Could not load your lesson records.</p> : loading ? (
        <p>Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No lessons match these filters.</p>
      ) : (
        filtered.map(l => (
          <div key={l.id} className="card" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 600, marginBottom: 2 }}>{formatDisplayDate(l.date)} · {formatDisplayTime(l.time)}</p>
              <p style={{ color: '#57606a', fontSize: 13 }}>{l.coach} · {l.location}</p>
              <span className={`status-badge status-${effectiveLessonStatus(l, at)}`}>{effectiveLessonStatus(l, at).replace(/^./, char => char.toUpperCase())}</span>
            </div>
            <Link href={withReturn(`/lessons/${l.id}`, currentUrl)} className="btn-secondary" style={{ width: 'auto', padding: '6px 12px', marginLeft: 8, flexShrink: 0 }}>
              View
            </Link>
          </div>
        ))
      )}
    </div>
  );
}

export default function RecordsPage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <RecordsContent />
    </Suspense>
  );
}
