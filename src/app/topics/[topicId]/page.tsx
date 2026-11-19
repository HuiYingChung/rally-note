'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { getCard, getAllNotes, getNote, getLesson } from '@/lib/db';
import type { TeachingCard, LessonNote, Lesson } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

interface NoteWithLesson {
  note: LessonNote;
  lesson: Lesson | undefined;
}

export default function TopicPage() {
  const { topicId } = useParams<{ topicId: string }>();
  const [card, setCard] = useState<TeachingCard | null>(null);
  const [sourceNotes, setSourceNotes] = useState<NoteWithLesson[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const c = await getCard(topicId);
      setCard(c ?? null);
      const all = await getAllNotes();
      const matching = all.filter(n => n.topicIds.includes(topicId));
      const withLessons = await Promise.all(
        matching.map(async n => ({ note: n, lesson: await getLesson(n.lessonId) }))
      );
      setSourceNotes(withLessons.sort((a, b) => {
        const da = a.lesson?.date ?? '';
        const db2 = b.lesson?.date ?? '';
        return db2.localeCompare(da);
      }));
      setLoading(false);
    }
    load();
  }, [topicId]);

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!card) return (
    <div className="page-content">
      <Link href="/notes" className="back-link">← Back to Lesson Notes</Link>
      <p style={{ color: '#cf222e' }}>Topic not found.</p>
    </div>
  );

  return (
    <div className="page-content">
      <Link href="/notes" className="back-link">← Back to Lesson Notes</Link>
      <h1 className="page-title">{card.title}</h1>

      {/* Evidence card */}
      <div className="card" style={{ marginBottom: 16 }}>
        <p style={{ fontSize: 14, lineHeight: 1.7, marginBottom: 8 }}>{card.passage}</p>
        <p style={{ fontSize: 12, color: '#57606a', borderTop: '1px solid #e5e7eb', paddingTop: 8 }}>
          {card.attribution}
        </p>
        <p style={{ fontSize: 12, color: '#57606a' }}>License: {card.license}</p>
        {card.sourceUrl && (
          <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn-link" style={{ display: 'inline-block', marginTop: 4 }}>
            View source →
          </a>
        )}
        {card.furtherReadingUrl && (
          <a href={card.furtherReadingUrl} target="_blank" rel="noopener noreferrer" className="btn-link" style={{ display: 'inline-block', marginTop: 4, marginLeft: 12 }}>
            Further reading →
          </a>
        )}
      </div>

      {/* Source notes */}
      <p className="section-title">Your notes on this topic ({sourceNotes.length})</p>
      {sourceNotes.length === 0 ? (
        <p style={{ color: '#57606a', fontSize: 14 }}>No notes linked to this topic yet.</p>
      ) : (
        sourceNotes.map(({ note, lesson }) => (
          <Link key={note.id} href={`/notes/${note.id}?fromTopic=${topicId}`} className="note-row">
            {lesson && (
              <p style={{ fontSize: 13, color: '#57606a', marginBottom: 2 }}>
                {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
              </p>
            )}
            <p style={{ fontWeight: 600, fontSize: 14, marginBottom: 2 }}>{note.practiceTopics || 'Note'}</p>
            <p style={{ fontSize: 13, color: '#57606a' }}>{note.originalText.slice(0, 100)}{note.originalText.length > 100 ? '…' : ''}</p>
          </Link>
        ))
      )}
    </div>
  );
}
