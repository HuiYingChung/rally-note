'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import WrappingSelect from '@/components/WrappingSelect';
import { getAllNotes, getAllLessons } from '@/lib/db';
import { getSavedAnswerLinks } from '@/lib/question-store';
import type { LessonNote, Lesson, NoteQuestionLink } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { filterLessonNotes, isCalendarDate, noteDate, sortLessonNotes } from '@/lib/noteViews';
import { learningTopics } from '@/lib/knowledge';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import styles from './note-layout.module.css';

// Return links carry an opaque view ID. The last search lives only in this tab's memory.
type NoteSearch = { path: string; keyword: string };
let lastSearch: NoteSearch | undefined;

function NotesContent() {
  const params = useSearchParams();
  const [search, setSearch] = useState(() => lastSearch);
  const topic = params.get('topic') || '';
  const selection = params.get('date') || '';
  const date = selection === 'cancelled' || isCalendarDate(selection) ? selection : '';
  const lessonId = params.get('lessonId') || '';
  const from = params.get('from') ? safeReturn(params.get('from'), '/calendar') : '';
  const [data, setData] = useState<{ notes: LessonNote[]; lessons: Map<string, Lesson>; answers: Map<string, NoteQuestionLink[]> } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const ticket = ++generation;
      try {
        const [notes, rows, links] = await Promise.all([getAllNotes(), getAllLessons(), getSavedAnswerLinks()]);
        if (ticket !== generation) return;
        const lessons = new Map(rows.map(l => [l.id, l]));
        const answers = new Map<string, NoteQuestionLink[]>();
        for (const link of links) answers.set(link.noteId, [...(answers.get(link.noteId) || []), link]);
        setData({ notes: sortLessonNotes(notes, lessons), lessons, answers });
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
  function location(selected: string, lesson: string, topicId: string, view = '') {
    const query = new URLSearchParams();
    if (selected) query.set('date', selected);
    if (lesson) query.set('lessonId', lesson);
    if (topicId) query.set('topic', topicId);
    if (view) query.set('view', view);
    const path = '/notes' + (query.size ? '?' + query : '');
    return from ? withReturn(path, from) : path;
  }
  const view = params.get('view') || '';
  const path = location(date, lessonId, topic, view);
  const keyword = search?.path === path ? search.keyword : '';
  const current = keyword ? path : location(date, lessonId, topic);
  function changeFilters(selected: string, lesson: string, topicId: string, text: string) {
    const nextView = text ? (keyword && view) || crypto.randomUUID() : '';
    const nextPath = location(selected, lesson, topicId, nextView);
    lastSearch = text ? { path: nextPath, keyword: text } : undefined;
    setSearch(lastSearch);
    if (nextPath !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', nextPath);
    }
  }
  const create = new URLSearchParams();
  if (isCalendarDate(date)) create.set('date', date);
  if (lessonId) create.set('lessonId', lessonId);
  const needle = keyword.trim().toLocaleLowerCase();
  const scoped = data ? filterLessonNotes(data.notes, data.lessons, date, lessonId) : [];
  const availableTopics = new Set(scoped.flatMap(note => note.topicIds ?? []));
  const topics = learningTopics.filter(t => t.id === topic || availableTopics.has(t.id)).sort((a, b) => a.title.localeCompare(b.title));
  const visible = scoped.filter(note => {
    if (topic && !note.topicIds?.includes(topic)) return false;
    if (!needle) return true;
    const answers = data?.answers.get(note.id) || [];
    const fields = [note.originalText, note.acceptedTranscript, note.practiceTopics, note.coachReminders, ...(note.aiSuggestions || []),
      ...answers.flatMap(link => [link.wording, link.answer])];
    return fields.some(field => field?.toLocaleLowerCase().includes(needle));
  });
  return <main className="page-content">
    {from && <Link className="back-link" href={from}>{returnLabel(from)}</Link>}
    <h1 className="page-title">Notes</h1>
    <Link className="btn-primary" href={withReturn('/notes/new' + (create.size ? '?' + create : ''), current)}>Create a Note</Link>
    <div className={styles.filterGroup}>
      <label htmlFor="notes-search">Search notes</label>
      <input id="notes-search" type="search" value={keyword} placeholder="Search by keyword"
        onChange={e => changeFilters('', '', topic, e.target.value)} />
      <label htmlFor="topic-filter">Topic</label>
      <WrappingSelect id="topic-filter" value={topic} options={[
        { value: '', label: 'All topics' }, ...topics.map(t => ({ value: t.id, label: t.title })),
      ]} onChange={value => changeFilters(date, lessonId, value, keyword)} />
      {(date || lessonId) && <Link className="btn-link" href={location('', '', topic)}>Show notes from all dates</Link>}
    </div>
    {error ? <p className="field-error" role="alert">Lesson notes could not be loaded. Reload to try again.</p> :
      !data ? <p>Loading…</p> : !visible.length ? <p className="empty-state">{keyword || topic || date || lessonId ? 'No notes match these filters.' : 'No saved notes yet.'}</p> :
      visible.map(note => {
        const lesson = data.lessons.get(note.lessonId);
        const preview = note.originalText || note.acceptedTranscript || data.answers.get(note.id)?.[0].wording || '';
        return <Link key={note.id} href={withReturn('/notes/' + encodeURIComponent(note.id), current)} className="note-row">
          <h2 className={styles.dateHeading}>{formatDisplayDate(noteDate(note, data.lessons))}{lesson && <> · {formatDisplayTime(lesson.time)}</>}</h2>
          {note.kind === 'cancelled' && <strong>Cancelled Lesson Note</strong>}
          {preview ? <p>{preview.length > 100 ? preview.slice(0,100) + '…' : preview}</p> : note.kind === 'regular' && <p>Lesson Note</p>}
        </Link>;
      })}
  </main>;
}

export default function NotesPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NotesContent /></Suspense>;
}
