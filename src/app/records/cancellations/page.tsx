'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from '@/components/AppNavigation';
import { useSearchParams } from 'next/navigation';
import { getAllCancellations, getAllLessons, getAllNotes } from '@/lib/db';
import type { Cancellation } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';

function History() {
  const params = useSearchParams();
  const back = safeReturn(params.get('from'), '/records');
  const path = withReturn('/records/cancellations', back);
  const [events, setEvents] = useState<Array<{ event: Cancellation; hasLesson: boolean; noteId?: string }>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([getAllCancellations(), getAllLessons(), getAllNotes()]).then(([history, lessons, notes]) => {
      if (!active) return;
      const lessonIds = new Set(lessons.map(l => l.id));
      const surviving = new Map(notes.map(n => [n.id, n]));
      setEvents(history.sort((a,b) => b.cancelledAt - a.cancelledAt).map(event => {
        const linked = event.archiveNoteId ? surviving.get(event.archiveNoteId) : undefined;
        return {event, hasLesson: lessonIds.has(event.lessonId),
          noteId: linked?.kind === 'cancelled' && linked.lessonId === event.lessonId ? linked.id : undefined};
      }));
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  return <main className="page-content">
    <Link href={back} className="back-link">{returnLabel(back)}</Link>
    <h1 className="page-title">Cancellation History</h1>
    {error ? <p className="field-error" role="alert">Cancellation history could not be loaded. Reload to try again.</p> :
      !events ? <p>Loading…</p> : !events.length ? <p className="empty-state">No cancellations recorded.</p> :
      events.map(({event, hasLesson, noteId}) => <article key={event.id} className="card">
        <h2 className="card-title">{formatDisplayDate(event.sessionDate)} · {formatDisplayTime(event.sessionTime)}</h2>
        <p className="meta">Cancelled on {new Date(event.cancelledAt).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'})}</p>
        {event.reason && <p>{event.reason}</p>}
        {hasLesson && <p><Link className="btn-link" href={withReturn('/lessons/' + encodeURIComponent(event.lessonId), path)}>View lesson record</Link></p>}
        {noteId && <p><Link className="btn-link" href={withReturn('/notes/' + encodeURIComponent(noteId), path)}>View cancellation note</Link></p>}
      </article>)}
  </main>;
}

export default function CancellationHistoryPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><History /></Suspense>;
}
