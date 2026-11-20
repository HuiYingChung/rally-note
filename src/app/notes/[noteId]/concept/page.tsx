'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PagerButton from '@/components/PagerButton';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { getNote, getLesson } from '@/lib/db';
import type { LessonNote, Lesson } from '@/lib/types';
import { relatedCards, conceptFromCard } from '@/lib/knowledge';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import styles from '../../note-layout.module.css';

function Concept() {
  const { noteId } = useParams<{ noteId: string }>();
  const path = usePathname();
  const params = useSearchParams();
  const current = path + (params.size ? '?' + params.toString() : '');
  const parent = safeReturn(params.get('from'), '/notes/' + encodeURIComponent(noteId));
  const fromBrief = /^\/lessons\/[^/]+\/brief(?:\?|$)/.test(parent);
  const [note, setNote] = useState<LessonNote | null>();
  const [lesson, setLesson] = useState<Lesson>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);

  useEffect(() => {
    let active = true;
    setNote(undefined); setLesson(undefined); setError(false); setCardIndex(0);
    async function load() {
      const source = await getNote(noteId);
      const booking = source ? await getLesson(source.lessonId) : undefined;
      if (active) {
        setNote(source ?? null);
        setLesson(booking);
      }
    }
    void load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [noteId, revision]);

  const cards = useMemo(() => note ? relatedCards(note.originalText || note.acceptedTranscript || '', note.topicIds) : [], [note]);
  const result = cards[cardIndex] && conceptFromCard(cards[cardIndex]);
  const reference = result?.citations[0];
  return <main className="page-content">
    <Link href={parent} className="back-link">{fromBrief ? 'Back to Next Lesson Brief' : 'Back to Lesson Note'}</Link>
    <h1 className="page-title">Related Concept</h1>
    {note && <section className={styles.excerpt}><h2 className="section-title">From your lesson note</h2>
      {lesson && <p className={styles.meta}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>}
      <p className={styles.prose}>{note.originalText || note.acceptedTranscript}</p>
    </section>}
    {note === undefined && !error && <p role="status">Loading your lesson note…</p>}
    {note === null && <p role="alert">This lesson note is no longer available.</p>}
    {error && <div role="alert"><p className="field-error">Could not load your lesson note.</p>
      <button className="btn-secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>}
    {note && cards.length === 0 && <p className="empty-state">No matching concept in the teaching library.</p>}
    {result && reference && <section className="card">
      {cards.length > 1 && <nav className={styles.cardNav} aria-label="Related teaching cards">
        <PagerButton direction="previous" label="Previous card" disabled={cardIndex === 0} onClick={() => setCardIndex(i => i - 1)} />
        <span aria-live="polite" aria-atomic="true">Card {cardIndex + 1} of {cards.length}</span>
        <PagerButton direction="next" label="Next card" disabled={cardIndex + 1 >= cards.length} onClick={() => setCardIndex(i => i + 1)} />
      </nav>}
      <h2 className="section-title">{result.title}</h2>
      <p>{result.explanation}</p>
      <footer className={styles.reference}>
        <a href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">{reference.title} · {reference.section}</a>
        <p>{reference.attribution}</p>
        {reference.adaptationNote && <p>{reference.adaptationNote}</p>}
        <a href={reference.licenseUrl} target="_blank" rel="noopener noreferrer">{reference.license}</a>
        {result.furtherReadingUrl && <a href={result.furtherReadingUrl} target="_blank" rel="noopener noreferrer">{result.furtherReadingTitle || 'Further reading'}</a>}
      </footer>
    </section>}
    {note && <Link className="btn-primary" href={withReturn('/questions/new?sourceNoteId=' + encodeURIComponent(noteId) + '&fromConcept=1', current)}>Prepare a coach question</Link>}
  </main>;
}

export default function RelatedConceptPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><Concept /></Suspense>;
}
