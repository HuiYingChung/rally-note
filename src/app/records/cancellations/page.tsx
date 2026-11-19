'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getAllCancellations, getLesson } from '@/lib/db';
import type { Cancellation, Lesson } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

export default function CancellationHistoryPage() {
  const [items, setItems] = useState<Array<{ c: Cancellation; lesson: Lesson | undefined }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAllCancellations().then(async (cs) => {
      const withLessons = await Promise.all(
        cs.map(async c => ({ c, lesson: await getLesson(c.lessonId) }))
      );
      setItems(withLessons.sort((a, b) => b.c.cancelledAt - a.c.cancelledAt));
      setLoading(false);
    });
  }, []);

  return (
    <div className="page-content">
      <Link href="/records" className="back-link">← Back to Lesson Records</Link>
      <h1 className="page-title">Cancellation History</h1>

      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <p className="empty-state">No cancellations recorded.</p>
      ) : (
        items.map(({ c, lesson }) => (
          <div key={c.id} className="card">
            <p style={{ fontWeight: 600, marginBottom: 2 }}>
              {formatDisplayDate(c.sessionDate)} · {formatDisplayTime(c.sessionTime)}
            </p>
            <p style={{ color: '#57606a', fontSize: 13 }}>
              Cancelled: {new Date(c.cancelledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
            {c.reason && <p style={{ fontSize: 13 }}>Reason: {c.reason}</p>}
            {lesson && (
              <Link href={`/lessons/${lesson.id}`} className="btn-link" style={{ display: 'inline-block', marginTop: 4 }}>
                View lesson record
              </Link>
            )}
            {c.archiveNoteId && (
              <Link href={`/notes/${c.archiveNoteId}`} className="btn-link" style={{ display: 'inline-block', marginTop: 4, marginLeft: 12 }}>
                View cancellation note
              </Link>
            )}
          </div>
        ))
      )}
    </div>
  );
}
