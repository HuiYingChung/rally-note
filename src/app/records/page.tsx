'use client';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getAllLessons } from '@/lib/db';
import type { Lesson } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

const DATE_OPTIONS = [
  { value: '', label: 'All dates' },
  { value: '2026-12', label: 'December 2026' },
  { value: '2026-11', label: 'November 2026' },
  { value: '2026-11-17', label: 'Nov 17, 2026' },
  { value: '2026-10', label: 'October 2026' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All lessons' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function RecordsContent() {
  const searchParams = useSearchParams();
  const initDate = searchParams.get('date') ?? '';
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [dateFilter, setDateFilter] = useState(initDate);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAllLessons().then(ls => {
      setLessons(ls.sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`)));
      setLoading(false);
    });
  }, []);

  // If initDate doesn't match a preset, add it dynamically
  const dateOptions = [...DATE_OPTIONS];
  if (initDate && !DATE_OPTIONS.find(o => o.value === initDate)) {
    dateOptions.push({ value: initDate, label: initDate });
  }

  const filtered = lessons.filter(l => {
    const dateMatch = !dateFilter ||
      (dateFilter.length === 10 ? l.date === dateFilter : l.date.startsWith(dateFilter.slice(0, 7)));
    const statusMatch = !statusFilter || l.status === statusFilter;
    return dateMatch && statusMatch;
  });

  return (
    <div className="page-content">
      <h1 className="page-title">Lesson Records</h1>

      {/* Filters */}
      <div className="form-group">
        <label htmlFor="dateFilter">Date range</label>
        <select id="dateFilter" value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
          {dateOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="statusFilter">Status</label>
        <select id="statusFilter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div style={{ marginBottom: 8 }}>
        <Link href="/records/cancellations" className="btn-link">View cancellation history</Link>
      </div>

      {loading ? (
        <p>Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No lessons match these filters.</p>
      ) : (
        filtered.map(l => (
          <div key={l.id} className="card" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 600, marginBottom: 2 }}>{formatDisplayDate(l.date)} · {formatDisplayTime(l.time)}</p>
              <p style={{ color: '#57606a', fontSize: 13 }}>{l.coach} · {l.location}</p>
              <span className={`status-badge status-${l.status}`}>{l.status.charAt(0).toUpperCase() + l.status.slice(1)}</span>
            </div>
            <Link href={`/lessons/${l.id}`} className="btn-secondary" style={{ width: 'auto', padding: '6px 12px', marginLeft: 8, flexShrink: 0 }}>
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
