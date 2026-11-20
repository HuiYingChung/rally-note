'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import DatePicker from '@/components/DatePicker';
import WrappingSelect from '@/components/WrappingSelect';
import { getAllNotes, getAllLessons } from '@/lib/db';
import type { LessonNote, Lesson } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { filterLessonNotes, isCalendarDate, sortLessonNotes } from '@/lib/noteViews';
import { learningTopics } from '@/lib/knowledge';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import styles from './note-layout.module.css';

function NotesContent() {
  const params = useSearchParams();
  const router = useRouter();
  const selection = params.get('date') || '';
  const date = selection === 'cancelled' || isCalendarDate(selection) ? selection : '';
  const lessonId = params.get('lessonId') || '';
  const from = params.get('from') ? safeReturn(params.get('from'), '/calendar') : '';
  const [data, setData] = useState<{ notes: LessonNote[]; lessons: Map<string, Lesson> } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const ticket = ++generation;
      try {
        const [notes, rows] = await Promise.all([getAllNotes(), getAllLessons()]);
        if (ticket !== generation) return;
        const lessons = new Map(rows.map(l => [l.id, l]));
        setData({ notes: sortLessonNotes(notes, lessons), lessons });
        setError(false);
      } catch { if (ticket === generation) setError(true); }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      ++generation;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  function location(selected: string, lesson: string) {
    const query = new URLSearchParams();
    if (selected) query.set('date', selected);
    if (lesson) query.set('lessonId', lesson);
    const path = '/notes' + (query.size ? '?' + query : '');
    return from ? withReturn(path, from) : path;
  }
  const current = location(date, lessonId);
  const create = new URLSearchParams();
  if (isCalendarDate(date)) create.set('date', date);
  if (lessonId) create.set('lessonId', lessonId);
  const visible = data ? filterLessonNotes(data.notes, data.lessons, date, lessonId) : [];
  const marked = data ? [...new Set(data.notes.flatMap(n => data.lessons.get(n.lessonId)?.date || []))] : [];
  return <main className="page-content">
    {from && <Link className="back-link" href={from}>{returnLabel(from)}</Link>}
    <h1 className="page-title">Lesson Notes</h1>
    <Link className="btn-primary" href={withReturn('/notes/new' + (create.size ? '?' + create : ''), current)}>Create note</Link>
    <div className={styles.filterGroup}>
      <DatePicker id="date-filter" label="Date" value={date} placeholder="All lesson dates" clearLabel="All lesson dates"
        specialOption={{ value: 'cancelled', label: 'Cancelled lessons' }} markedDates={marked} markerLabel="Saved note"
        onChange={choice => router.replace(location(choice, ''), { scroll: false })} />
      <label htmlFor="topic-filter">Learning topic</label>
      <WrappingSelect id="topic-filter" value="" options={[
        { value: '', label: 'Select a topic' },
        ...learningTopics.map(topic => ({ value: topic.id, label: topic.title })),
      ]} onChange={topic => { if (topic) router.push(withReturn('/topics/' + encodeURIComponent(topic), current)); }} />
    </div>
    {error ? <p className="field-error" role="alert">Lesson notes could not be loaded. Reload to try again.</p> :
      !data ? <p>Loading…</p> : !visible.length ? <p className="empty-state">No saved lesson notes.</p> :
      visible.map(note => {
        const lesson = data.lessons.get(note.lessonId);
        const preview = note.originalText || note.acceptedTranscript || '';
        return <Link key={note.id} href={withReturn('/notes/' + encodeURIComponent(note.id), current)} className="note-row">
          {lesson && <h2 className={styles.dateHeading}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</h2>}
          {note.kind === 'cancelled' && <strong>Cancelled Lesson Note</strong>}
          {preview ? <p>{preview.length > 100 ? preview.slice(0,100) + '…' : preview}</p> : note.kind === 'regular' && <p>Lesson Note</p>}
        </Link>;
      })}
  </main>;
}

export default function NotesPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NotesContent /></Suspense>;
}
