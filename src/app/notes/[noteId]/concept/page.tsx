'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from '@/components/AppNavigation';
import PagerButton from '@/components/PagerButton';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { getNote, getLesson } from '@/lib/db';
import { getSavedAnswerLinks } from '@/lib/question-store';
import type { LessonNote, Lesson } from '@/lib/types';
import { relatedCards, conceptFromCard } from '@/lib/knowledge';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import styles from '../../note-layout.module.css';

function Concept({ noteId }: { noteId: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const parent = safeReturn(params.get('from'), '/notes/' + encodeURIComponent(noteId));
  const fromBrief = /^\/lessons\/[^/]+\/brief(?:\?|$)/.test(parent);
  const [note, setNote] = useState<LessonNote | null>();
  const [lesson, setLesson] = useState<Lesson>();
  const [linkedExcerpt, setLinkedExcerpt] = useState('');
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [cardChoice, setCardChoice] = useState<string>();

  useEffect(() => {
    let active = true;
    setNote(undefined); setLesson(undefined); setLinkedExcerpt(''); setError(false); setCardChoice(undefined);
    async function load() {
      const source = await getNote(noteId);
      const needsLinkedText = source?.kind === 'regular' && !source.originalText?.trim() &&
        !source.acceptedTranscript?.trim() && !source.topicIds?.length &&
        !source.practiceTopics?.trim() && !source.coachReminders?.trim() && !source.aiSuggestions?.length;
      const [booking, links] = await Promise.all([
        source?.lessonId ? getLesson(source.lessonId) : undefined,
        needsLinkedText ? getSavedAnswerLinks(noteId) : [],
      ]);
      if (active) {
        setNote(source ?? null);
        setLesson(booking);
        setLinkedExcerpt(links.map(link => [link.wording, link.answer].filter(Boolean).join('\n')).join('\n\n'));
      }
    }
    void load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [noteId, revision]);

  const excerpt = linkedExcerpt || note?.originalText || note?.acceptedTranscript || '';
  const cards = useMemo(() => note ? relatedCards(excerpt, note.topicIds) : [], [excerpt, note]);
  const cardIndex = Math.max(0, cards.findIndex(card => card.id === (cardChoice ?? params.get('cardId'))));
  const card = cards[cardIndex];
  const result = card && conceptFromCard(card);
  const reference = result?.citations[0];
  const questionParams = new URLSearchParams({ sourceNoteId: noteId, fromConcept: '1' });
  const returnParams = new URLSearchParams(params.toString());
  if (card) {
    questionParams.set('cardId', card.id);
    returnParams.set('cardId', card.id);
  }
  const current = path + (returnParams.size ? '?' + returnParams.toString() : '');
  return <main className="page-content">
    <Link href={parent} className="back-link">{fromBrief ? 'Back to Next Lesson Brief' : 'Back to Lesson Note'}</Link>
    <h1 className="page-title">Related Concept</h1>
    {note && <section className={styles.excerpt}><h2 className="section-title">{linkedExcerpt ? 'From linked questions' : 'From your lesson note'}</h2>
      {lesson && <p className={styles.meta}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>}
      {!lesson && note.date && <p className={styles.meta}>{formatDisplayDate(note.date)}</p>}
      <p className={styles.prose}>{excerpt}</p>
    </section>}
    {note === undefined && !error && <p role="status">Loading your lesson note…</p>}
    {note === null && <p role="alert">This lesson note is no longer available.</p>}
    {error && <div role="alert"><p className="field-error">Could not load your lesson note.</p>
      <button className="btn-secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>}
    {note && cards.length === 0 && <p className="empty-state">No matching concept in the teaching library.</p>}
    {result && reference && <section className="card">
      {cards.length > 1 && <nav className={styles.cardNav} aria-label="Related teaching cards">
        <PagerButton direction="previous" label="Previous card" disabled={cardIndex === 0} onClick={() => setCardChoice(cards[cardIndex - 1]?.id)} />
        <span aria-live="polite" aria-atomic="true">Card {cardIndex + 1} of {cards.length}</span>
        <PagerButton direction="next" label="Next card" disabled={cardIndex + 1 >= cards.length} onClick={() => setCardChoice(cards[cardIndex + 1]?.id)} />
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
    {note && <Link className="btn-primary" href={withReturn('/questions/new?' + questionParams.toString(), current)}>Add a question</Link>}
  </main>;
}

export default function RelatedConceptPage() {
  const { noteId } = useParams<{ noteId: string }>();
  return <Suspense fallback={<p className="page-content">Loading…</p>}><Concept key={noteId} noteId={noteId} /></Suspense>;
}
