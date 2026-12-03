'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link, { useAppRouter } from '@/components/AppNavigation';
import { useSearchParams } from 'next/navigation';
import WrappingSelect from '@/components/WrappingSelect';
import { getAllNotes, getAllLessons, getAllCancellations } from '@/lib/db';
import { getSavedAnswerLinks } from '@/lib/question-store';
import { noteKeywordFilter, noteKeywordText } from '@/lib/note-keywords';
import type { Cancellation, LessonNote, Lesson, NoteQuestionLink } from '@/lib/types';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { filterLessonNotes, indexNoteArchives, isCalendarDate, noteDate, noteTime, sortLessonNotes } from '@/lib/noteViews';
import { learningTopics, noteMatchesTopic } from '@/lib/knowledge';
import { safeReturn, withReturn } from '@/lib/navigation';
import { returnLabel } from '@/lib/navigation-label';
import styles from './note-layout.module.css';

const topicOptions = [
  { value: '', label: 'All topics' },
  ...learningTopics.map(topic => ({ value: topic.id, label: topic.title }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en')),
];

// Return links identify each search without putting its private text in the URL or persistent storage.
const keywordsByView = new Map<string, string>();

interface NotesData {
  notes: LessonNote[];
  lessons: Map<string, Lesson>;
  archives: ReadonlyMap<string, Cancellation>;
  answers: Map<string, NoteQuestionLink[]>;
  keywordText: Map<string, string>;
}

function NotesContent() {
  const params = useSearchParams();
  const router = useAppRouter();
  const [search, setSearch] = useState<{ view: string; keyword: string }>();
  const results = useRef<HTMLElement>(null);
  const topic = params.get('topic') || '';
  const selection = params.get('date') || '';
  const date = selection === 'cancelled' || isCalendarDate(selection) ? selection : '';
  const lessonId = params.get('lessonId') || '';
  const widenLabel = lessonId || date === 'cancelled' ? 'Search all notes' : 'Show notes from all dates';
  const from = params.get('from') ? safeReturn(params.get('from'), '/calendar') : '';
  const [data, setData] = useState<NotesData | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const ticket = ++generation;
      try {
        const [notes, rows, links, cancellations] = await Promise.all([
          getAllNotes(), getAllLessons(), getSavedAnswerLinks(), getAllCancellations(),
        ]);
        if (ticket !== generation) return;
        const lessons = new Map(rows.map(l => [l.id, l]));
        const archives = indexNoteArchives(cancellations);
        const answers = new Map<string, NoteQuestionLink[]>();
        for (const link of links) answers.set(link.noteId, [...(answers.get(link.noteId) || []), link]);
        const keywordText = new Map(notes.map(note => [note.id, noteKeywordText(note, answers.get(note.id))]));
        setData({ notes: sortLessonNotes(notes, lessons, archives), lessons, answers, archives, keywordText });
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
  const keyword = search?.view === view ? search.keyword : keywordsByView.get(view) || '';
  const current = keyword ? path : location(date, lessonId, topic);
  function changeFilters(selected: string, lesson: string, topicId: string, text: string) {
    const nextView = text ? (keyword && view) || crypto.randomUUID() : '';
    const nextPath = location(selected, lesson, topicId, nextView);
    if (text) keywordsByView.set(nextView, text);
    else keywordsByView.delete(view);
    setSearch({ view: nextView, keyword: text });
    if (nextPath !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', nextPath);
    }
  }
  const create = new URLSearchParams();
  if (isCalendarDate(date)) create.set('date', date);
  if (lessonId) create.set('lessonId', lessonId);
  const needle = keyword.trim();
  const matchesKeyword = useMemo(() => noteKeywordFilter(keyword), [keyword]);
  const scoped = useMemo(() => {
    if (!data) return [];
    const notes = filterLessonNotes(data.notes, data.lessons, date, lessonId, data.archives);
    return topic ? notes.filter(note => noteMatchesTopic(note, topic)) : notes;
  }, [data, date, lessonId, topic]);
  const visible = data && needle ? scoped.filter(note => matchesKeyword(data.keywordText.get(note.id) || '')) : scoped;
  return <main className="page-content">
    {from && <Link className="back-link" href={from}>{returnLabel(from)}</Link>}
    <h1 className="page-title">Notes</h1>
    <Link className="btn-primary" href={withReturn('/notes/new' + (create.size ? '?' + create : ''), current)}>Create a Note</Link>
    <div className={styles.filterGroup}>
      <form role="search" aria-label="Notes" onSubmit={event => {
        event.preventDefault();
        changeFilters(date, lessonId, topic, keyword.trim());
        results.current?.focus();
      }}>
        <label htmlFor="notes-search">Search by keyword</label>
        <div className={styles.keywordRow}>
          <input id="notes-search" type="search" enterKeyHint="search" value={keyword} placeholder="e.g. defense"
            onChange={e => changeFilters(date, lessonId, topic, e.target.value)} />
          <button className="btn-secondary" type="submit">Search</button>
        </div>
      </form>
      <label htmlFor="topic-filter">Search by topic</label>
      <WrappingSelect id="topic-filter" value={topic} options={topicOptions}
        onChange={value => changeFilters(date, lessonId, value, keyword)} />
      {(date || lessonId) && <Link className="btn-link" href={location('', '', topic)} onNavigate={event => {
        if (!keyword) return;
        event.preventDefault();
        const allDatesView = crypto.randomUUID();
        keywordsByView.set(allDatesView, keyword);
        router.push(location('', '', topic, allDatesView));
      }}>{widenLabel}</Link>}
    </div>
    <section ref={results} tabIndex={-1} aria-label="Search results"
      aria-describedby={needle && data && !error ? 'note-search-summary' : undefined}>
      {needle && data && !error && visible.length > 0 && <p id="note-search-summary">{visible.length} {visible.length === 1 ? 'note' : 'notes'} found</p>}
      {error ? <p className="field-error" role="alert">Lesson notes could not be loaded. Reload to try again.</p> :
        !data ? <p>Loading…</p> : !visible.length ? <p className="empty-state" id="note-search-summary">
          {keyword || topic || date || lessonId ? 'No notes match these filters.' : 'No saved notes yet.'}
        </p> : visible.map(note => {
          const time = noteTime(note, data.lessons, data.archives);
          const preview = note.originalText || note.acceptedTranscript || data.answers.get(note.id)?.[0].wording || '';
          return <Link key={note.id} href={withReturn('/notes/' + encodeURIComponent(note.id), current)} className="note-row">
            <h2 className={styles.dateHeading}>{formatDisplayDate(noteDate(note, data.lessons, data.archives))}{time && <> · {formatDisplayTime(time)}</>}</h2>
            {note.kind === 'cancelled' && <strong>Cancelled Lesson Note</strong>}
            {preview ? <p>{preview.length > 100 ? preview.slice(0,100) + '…' : preview}</p> : note.kind === 'regular' && <p>Lesson Note</p>}
          </Link>;
        })}
    </section>
  </main>;
}

export default function NotesPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><NotesContent /></Suspense>;
}
