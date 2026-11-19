'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { getNote, getLesson } from '@/lib/db';
import type { LessonNote, Lesson } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

interface RelatedResult {
  outcome: 'match' | 'no_match';
  cardId?: string;
  title?: string;
  explanation?: string;
  passage?: string;
  attribution?: string;
  license?: string;
  sourceUrl?: string;
  furtherReadingUrl?: string;
}

export default function RelatedConceptPage() {
  const { noteId } = useParams<{ noteId: string }>();
  const [note, setNote] = useState<LessonNote | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [result, setResult] = useState<RelatedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchedOnce, setFetchedOnce] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getNote(noteId).then(async n => {
      if (n) {
        setNote(n);
        const l = await getLesson(n.lessonId);
        setLesson(l ?? null);
      }
    });
  }, [noteId]);

  async function findRelated() {
    if (!note) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/knowledge/related', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: note.originalText, topicIds: note.topicIds }),
      });
      const data = await res.json();
      setResult(data);
      setFetchedOnce(true);
    } catch {
      setError('Could not connect. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (note && !fetchedOnce) {
      findRelated();
    }
  }, [note]);

  return (
    <div className="page-content">
      <Link href={`/notes/${noteId}`} className="back-link">← Back to Note</Link>
      <h1 className="page-title">Related Concept</h1>

      {lesson && note && (
        <div className="card" style={{ marginBottom: 12 }}>
          <p style={{ fontSize: 13, color: '#57606a' }}>
            {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
          </p>
          <p style={{ fontSize: 13 }}>{note.originalText.slice(0, 100)}{note.originalText.length > 100 ? '…' : ''}</p>
        </div>
      )}

      {loading && <p style={{ color: '#57606a' }}>Searching teaching library…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}

      {result && result.outcome === 'no_match' && (
        <div className="card">
          <p style={{ fontWeight: 600, marginBottom: 4 }}>No matching concept in the teaching library.</p>
          <p style={{ color: '#57606a', fontSize: 14 }}>No reference material was found for this note.</p>
        </div>
      )}

      {result && result.outcome === 'match' && (
        <div>
          <div className="card">
            <p style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>{result.title}</p>
            {result.explanation && <p style={{ fontSize: 14, marginBottom: 8 }}>{result.explanation}</p>}
            {result.passage && (
              <details style={{ marginBottom: 8 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13, color: '#3b82d4' }}>View source passage</summary>
                <p style={{ fontSize: 13, color: '#57606a', marginTop: 6, fontStyle: 'italic' }}>{result.passage}</p>
              </details>
            )}
            {result.attribution && (
              <p style={{ fontSize: 12, color: '#57606a', borderTop: '1px solid #e5e7eb', paddingTop: 8, marginTop: 8 }}>
                {result.attribution}
              </p>
            )}
            {result.license && (
              <p style={{ fontSize: 12, color: '#57606a' }}>License: {result.license}</p>
            )}
            {result.sourceUrl && (
              <a href={result.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn-link" style={{ display: 'inline-block', marginTop: 4 }}>
                View source →
              </a>
            )}
            {result.furtherReadingUrl && (
              <a href={result.furtherReadingUrl} target="_blank" rel="noopener noreferrer" className="btn-link" style={{ display: 'inline-block', marginTop: 4, marginLeft: 12 }}>
                Further reading →
              </a>
            )}
          </div>

          <Link
            href={`/questions/new?sourceNoteId=${noteId}&fromConcept=1`}
            className="btn-primary"
            style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}
          >
            Ask coach a question
          </Link>
        </div>
      )}

      {fetchedOnce && (
        <button className="btn-secondary" onClick={findRelated} disabled={loading}>
          Search again
        </button>
      )}
    </div>
  );
}
