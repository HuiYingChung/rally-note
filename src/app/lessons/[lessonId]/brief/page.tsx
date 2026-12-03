'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from '@/components/AppNavigation';
import { requestPageAi } from '@/lib/page-ai-request';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { getAllLessons, getAllNotes, getAllQuestions } from '@/lib/db';
import { assignPendingQuestion } from '@/lib/question-store';
import { effectiveLessonStatus, formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { useLessonClock } from '@/lib/useLessonClock';
import { learningTopics, noteTopicIds, supportingNotes } from '@/lib/knowledge';
import { safeReturn, withReturn } from '@/lib/navigation';
import type { CoachQuestion, Lesson } from '@/lib/types';

type Source = ReturnType<typeof supportingNotes>[number];
interface BriefData {
  target?: Lesson;
  sources: Source[];
  questions: CoachQuestion[];
}

function Brief({ lessonId }: { lessonId: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const current = path + (params.size ? '?' + params.toString() : '');
  const parent = safeReturn(params.get('from'), '/calendar');
  const fromTopic = parent.startsWith('/topics/');
  const parentLabel = fromTopic ? 'Learning Topic' : parent.startsWith('/questions') ? 'My Questions'
    : parent.startsWith('/lessons/') ? 'Lesson Record' : 'Calendar';
  const at = useLessonClock();
  const [data, setData] = useState<BriefData>();
  const [focus, setFocus] = useState<{ focus: string; sourceNoteIds: string[] }>();
  const [error, setError] = useState('');
  const [assignError, setAssignError] = useState('');
  const [assigning, setAssigning] = useState('');
  const [revision, setRevision] = useState(0);
  const focusRequest = useRef<AbortController | null>(null);
  const [generating, setGenerating] = useState(false);
  const [focusError, setFocusError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setData(undefined); setFocus(undefined); setError(''); setAssignError('');
      try {
        const [lessons, notes, questions] = await Promise.all([getAllLessons(), getAllNotes(), getAllQuestions()]);
        if (controller.signal.aborted) return;
        const target = lessons.find(l => l.id === lessonId);
        const sources = target ? supportingNotes(target, lessons, notes) : [];
        setData({ target, sources, questions });
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the lesson brief.');
      }
    }
    void load();
    return () => { controller.abort(); focusRequest.current?.abort(); };
  }, [lessonId, revision]);

  async function generateFocus() {
    if (!data?.target || !data.sources.length || focusRequest.current) return;
    const controller = new AbortController();
    focusRequest.current = controller;
    setGenerating(true); setFocusError('');
    try {
      const noteExcerpts = data.sources.map(({ note }) => ({ id: note.id, text: note.originalText.slice(0, 3000) }));
      const result = await requestPageAi<{ focus: string; sourceNoteIds: string[] }>('/api/lessons/brief',
        { targetDate: data.target.date, noteExcerpts }, controller.signal, true);
      const validIds = new Set(noteExcerpts.map(item => item.id));
      if (typeof result.focus !== 'string' || !Array.isArray(result.sourceNoteIds) ||
          !result.sourceNoteIds.every(id => validIds.has(id))) throw new Error('The practice focus did not identify its supporting notes.');
      if (!controller.signal.aborted) setFocus(result);
    } catch (cause) {
      if (!controller.signal.aborted) setFocusError(cause instanceof Error ? cause.message : 'Could not generate a practice focus.');
    } finally {
      focusRequest.current = null;
      if (!controller.signal.aborted) setGenerating(false);
    }
  }

  async function assign(id: string) {
    if (assigning) return;
    setAssignError(''); setAssigning(id);
    try {
      await assignPendingQuestion(id, lessonId);
      const questions = await getAllQuestions();
      setData(current => current?.target?.id === lessonId ? { ...current, questions } : current);
    } catch (cause) {
      setAssignError(cause instanceof Error ? cause.message : 'Could not assign this question.');
    } finally { setAssigning(''); }
  }

  const target = data?.target;
  const available = target && effectiveLessonStatus(target, at) === 'scheduled';
  const open = (data?.questions || []).filter(q => q.status === 'open' && q.listVisible);
  const assigned = open.filter(q => q.targetLessonId === lessonId);
  const pending = open.filter(q => !q.targetLessonId);
  const supporting = focus ? (data?.sources || []).filter(row => focus.sourceNoteIds.includes(row.note.id)) : data?.sources || [];
  const first = supporting[0]?.note;
  const firstTopics = first ? noteTopicIds(first) : [];
  const topic = learningTopics.find(t => firstTopics.includes(t.id));

  return <main className="page-content">
    <Link className="back-link" href={parent}>Back to {parentLabel}</Link>
    <h1 className="page-title">Next Lesson Brief</h1>
    {error && <div role="alert"><p className="field-error">{error}</p><button className="btn-secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>}
    {!data && !error && <p role="status">Loading your lesson…</p>}
    {data && !available && (target ? <p>This lesson is no longer upcoming.</p> : <p role="alert">Lesson not found.</p>)}
    {available && target && data && <>
      <p className="meta">{formatDisplayDate(target.date)} · {formatDisplayTime(target.time)}</p>
      <p className="meta">{target.coach} · {target.location}</p>
      {target.planNotes?.trim() && <section className="card">
        <h2 className="section-title">Your plan for this lesson</h2>
        <p className="whitespace-pre-wrap">{target.planNotes}</p>
      </section>}
      <section className="card feature-card" aria-labelledby="past-lesson-notes">
        <h2 className="section-title" id="past-lesson-notes">From past lesson notes</h2>
        {!data.sources.length && <p>No supporting lesson notes yet.</p>}
        {!!data.sources.length && !focus && <>
          <p id="brief-ai-disclosure">Generating a focus sends the lesson date and the first 3,000 characters of each listed note to RallyNote. When live AI is enabled, IBM watsonx processes these excerpts.</p>
          <button className="btn-secondary" disabled={generating} onClick={generateFocus} aria-describedby="brief-ai-disclosure">
            {generating ? 'Generating…' : focusError ? 'Retry AI practice focus' : 'Generate AI practice focus'}
          </button>
          {focusError && <p role="alert" className="field-error">{focusError}</p>}
        </>}
        {focus && <p role="status">{focus.focus}</p>}
        {supporting.length > 0 && <ul className="mt-3" aria-label="Source notes">
          {supporting.map(({ note, lesson }) => <li key={note.id}>
            <Link className="btn-link" href={withReturn('/notes/' + encodeURIComponent(note.id), current)}>
              {formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}
            </Link>
          </li>)}
        </ul>}
      </section>
      <section className="card">
        <h2 className="section-title">Open coach questions</h2>
        {assigned.length ? <ul>{assigned.map(q => <li key={q.id}>{q.wording}</li>)}</ul> : <p>No open questions for this lesson.</p>}
      </section>
      {pending.length > 0 && <section className="card"><h2 className="section-title">Pending questions</h2>
        {pending.map(q => <div key={q.id}><p>{q.wording}</p><button className="btn-secondary" disabled={!!assigning} onClick={() => assign(q.id)}>
          {assigning === q.id ? 'Assigning…' : 'Assign to this lesson'}</button></div>)}
        {assignError && <p className="field-error" role="alert">{assignError}</p>}
      </section>}
      {first && <nav className="action-stack" aria-label="Related to past lesson notes">
        {!fromTopic && topic && <Link className="btn-secondary" href={withReturn('/topics/' + encodeURIComponent(topic.id), current)}>View related lessons</Link>}
        <Link className="btn-secondary" href={withReturn('/notes/' + encodeURIComponent(first.id) + '/concept', current)}>View related concept</Link>
      </nav>}
    </>}
  </main>;
}

export default function BriefPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  return <Suspense fallback={<p className="page-content">Loading…</p>}><Brief key={lessonId} lessonId={lessonId} /></Suspense>;
}
