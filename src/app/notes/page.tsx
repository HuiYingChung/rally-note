'use client';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getAllNotes, getAllLessons, getAllCards } from '@/lib/db';
import type { LessonNote, Lesson, TeachingCard } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';

function NotesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initDate = searchParams.get('date') ?? '';
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [cards, setCards] = useState<TeachingCard[]>([]);
  const [dateFilter, setDateFilter] = useState(initDate);
  const [topicFilter, setTopicFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getAllNotes(), getAllLessons(), getAllCards()]).then(([n, l, c]) => {
      setNotes(n.sort((a, b) => b.createdAt - a.createdAt));
      setLessons(l);
      setCards(c);
      setLoading(false);
    });
  }, []);

  function getLesson(lessonId: string) {
    return lessons.find(l => l.id === lessonId);
  }

  const filtered = notes.filter(n => {
    const lesson = getLesson(n.lessonId);
    const dateMatch = !dateFilter || lesson?.date === dateFilter;
    const topicMatch = !topicFilter || n.topicIds.includes(topicFilter);
    return dateMatch && topicMatch;
  });

  // Unique lesson dates for filter
  const lessonDates = Array.from(
    new Set(notes.map(n => getLesson(n.lessonId)?.date).filter(Boolean) as string[])
  ).sort((a, b) => b.localeCompare(a));

  return (
    <div className="page-content">
      <h1 className="page-title">Lesson Notes</h1>

      <Link href="/notes/new" className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', marginBottom: 16 }}>
        Create note
      </Link>

      {/* Filters */}
      <div className="form-group">
        <label htmlFor="dateFilter">Date</label>
        <select id="dateFilter" value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
          <option value="">All lesson dates</option>
          <option value="cancelled">Cancelled lessons</option>
          {lessonDates.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="topicFilter">Learning topic</label>
        <select id="topicFilter" value={topicFilter} onChange={e => {
          if (e.target.value) {
            router.push(`/topics/${e.target.value}`);
          } else {
            setTopicFilter('');
          }
        }}>
          <option value="">All topics</option>
          {cards.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>

      {loading ? (
        <p>Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No saved lesson notes.</p>
      ) : (
        filtered.map(n => {
          const lesson = getLesson(n.lessonId);
          return (
            <Link key={n.id} href={`/notes/${n.id}`} className="note-row">
              {lesson && (
                <p style={{ fontSize: 13, color: '#57606a', marginBottom: 2 }}>
                  {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
                  {n.kind === 'cancelled' && ' · Cancelled'}
                </p>
              )}
              <p style={{ fontWeight: 600, marginBottom: 2 }}>{n.practiceTopics || 'Note'}</p>
              <p style={{ fontSize: 13, color: '#57606a' }}>{n.originalText.slice(0, 100)}{n.originalText.length > 100 ? '…' : ''}</p>
            </Link>
          );
        })
      )}
    </div>
  );
}

export default function NotesPage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <NotesContent />
    </Suspense>
  );
}
