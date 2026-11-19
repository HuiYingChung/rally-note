'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { getNote, getLesson } from '@/lib/db';
import type { LessonNote, Lesson } from '@/lib/types';
import type { relatedConcept } from '@/lib/knowledge';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';

function Concept() {
  const { noteId } = useParams<{ noteId: string }>();
  const path = usePathname();
  const params = useSearchParams();
  const current = path + (params.size ? '?' + params.toString() : '');
  const parent = safeReturn(params.get('from'), '/notes/' + encodeURIComponent(noteId));
  const fromBrief = /^\/lessons\/[^/]+\/brief(?:\?|$)/.test(parent);
  const [note, setNote] = useState<LessonNote>();
  const [lesson, setLesson] = useState<Lesson>();
  const [result, setResult] = useState<ReturnType<typeof relatedConcept>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setBusy(true); setError(''); setResult(undefined); setNote(undefined); setLesson(undefined);
      try {
        const source = await getNote(noteId);
        if (!source) throw new Error('This lesson note is no longer available.');
        const booking = await getLesson(source.lessonId);
        if (controller.signal.aborted) return;
        setNote(source); setLesson(booking);
        const response = await fetch('/api/knowledge/related', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ text: source.originalText, topicIds: source.topicIds }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'Could not search the teaching library.');
        if (data.outcome !== 'no_match' && !(data.outcome === 'match' && Array.isArray(data.citations) && data.citations[0])) {
          throw new Error('The teaching library returned an incomplete result.');
        }
        if (!controller.signal.aborted) setResult(data);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not look up this lesson.');
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [noteId, revision]);

  const reference = result?.outcome === 'match' ? result.citations[0] : undefined;
  return <main className="page-content">
    <Link href={parent} className="back-link">{fromBrief ? 'Back to Next Lesson Brief' : 'Back to Lesson Note'}</Link>
    <h1 className="page-title">Related Concept</h1>
    {note && <section className="card"><h2 className="section-title">From your lesson note</h2>
      {lesson && <p>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>}
      <p>{note.originalText}</p>
    </section>}
    {busy && <p role="status">Searching the teaching library…</p>}
    {error && <div role="alert"><p className="field-error">{error}</p>
      <button className="btn-secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>}
    {result?.outcome === 'no_match' && <p className="empty-state">No matching concept in the teaching library.</p>}
    {result?.outcome === 'match' && reference && <>
      <section className="card">
        <h2 className="section-title">{result.title}</h2>
        <p>{result.explanation}</p>
        <p>{reference.attribution}</p>
        <p><a href={reference.licenseUrl} target="_blank" rel="noopener noreferrer">{reference.license}</a> · wording adapted</p>
        <p><a href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">Read UGA source</a></p>
        {result.furtherReadingUrl && <p><a href={result.furtherReadingUrl} target="_blank" rel="noopener noreferrer">BWF further reading</a></p>}
      </section>
      <Link className="btn-primary" href={withReturn('/questions/new?sourceNoteId=' + encodeURIComponent(noteId) + '&fromConcept=1', current)}>Prepare a coach question</Link>
    </>}
  </main>;
}

export default function RelatedConceptPage() {
  return <Suspense fallback={<p>Loading…</p>}><Concept /></Suspense>;
}
