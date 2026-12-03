'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link, { useAppRouter } from '@/components/AppNavigation';
import { useSearchParams } from 'next/navigation';
import { getAllLessons, getLesson, getNote } from '@/lib/db';
import { formatDisplayDate, formatDisplayTime, lessonStartMs, now } from '@/lib/clock';
import { safeReturn, withReturn } from '@/lib/navigation';
import { requestPageAi } from '@/lib/page-ai-request';
import { saveCoachQuestion } from '@/lib/question-store';
import { reviewedTeachingCards } from '@/lib/knowledge';
import WrappingSelect from '@/components/WrappingSelect';
import type { Lesson, LessonNote } from '@/lib/types';
import styles from '../questions.module.css';

const personalSuggestion = 'When should I start my split step as my opponent hits?';
type Citation = { title: string; sourceUrl: string; section?: string; adaptationNote?: string; license?: string; licenseUrl?: string; attribution?: string };
type SourceResult = { outcome: 'supported'; answer: string; citations: Citation[] } | { outcome: 'insufficient_evidence' };
type Draft = { id: string; wording: string; wordingChosen?: true; targetLessonId: string; checked?: { wording: string; result: SourceResult } };
type Context = { source?: LessonNote; lesson?: Lesson; targets: Lesson[] };

function loadDraft(key: string, formerPrefill?: string): Draft | undefined {
  try {
    const d = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (d && typeof d.id === 'string' && typeof d.wording === 'string' && typeof d.targetLessonId === 'string') {
      if (d.wording && !d.wordingChosen) {
        // Older card forms wrote the example to the draft before the learner interacted.
        if (d.wording === formerPrefill && !d.checked) return { ...d, wording: '' };
        return { ...d, wordingChosen: true };
      }
      return d;
    }
  } catch { /* Start a fresh draft when this tab has no readable saved draft. */ }
}
function remember(key: string, draft?: Draft) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch { return false; }
}
function draftOrigin(from: string, hasCard: boolean) {
  if (!hasCard) return from;
  const url = new URL(from, 'https://rallynote.invalid');
  url.searchParams.delete('cardId');
  return url.pathname + url.search + url.hash;
}
function lessonLabel(lesson: Lesson) {
  return formatDisplayDate(lesson.date) + ' · ' + formatDisplayTime(lesson.time) + ' · ' + lesson.coach + ' · ' + lesson.location;
}
function httpsLink(url?: string) {
  try { return url && new URL(url).protocol === 'https:' ? url : undefined; }
  catch { return undefined; }
}
async function getContext(sourceId: string): Promise<Context> {
  if (!sourceId) return { targets: [] };
  const [source, lessons] = await Promise.all([getNote(sourceId), getAllLessons()]);
  if (!source) throw new Error('This source note no longer exists.');
  const lesson = source.lessonId ? await getLesson(source.lessonId) : undefined;
  if (source.lessonId && !lesson) throw new Error('The lesson for this note no longer exists.');
  const at = now().getTime();
  const targets = lessons.filter(l => l.status === 'scheduled' && lessonStartMs(l) > at)
    .sort((a, b) => lessonStartMs(a) - lessonStartMs(b) || a.id.localeCompare(b.id));
  return { source, lesson, targets };
}
function QuestionForm({ sourceId, from, fromConcept, checkingView, formUrl, cardId }: {
  sourceId: string; from: string; fromConcept: boolean; checkingView: boolean; formUrl: string;
  cardId?: string;
}) {
  const router = useAppRouter();
  const field = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);
  const active = useRef(true);
  const [saving, setSaving] = useState(false);
  const [context, setContext] = useState<Context | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [suggestion, setSuggestion] = useState('');
  const [suggestionError, setSuggestionError] = useState('');
  const [suggestionRetry, setSuggestionRetry] = useState(0);
  const retryRequested = useRef(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const card = reviewedTeachingCards.find(candidate => candidate.id === cardId);
  const contextual = !!sourceId;
  const example = card?.learnerQuestion || (contextual ? suggestion : personalSuggestion);
  const origin = draftOrigin(from, !!card);
  const legacyKey = 'rally-note:question-draft:' + JSON.stringify([sourceId, origin]);
  const key = card ? 'rally-note:question-draft:' + JSON.stringify([sourceId, origin, card.id]) : legacyKey;

  useEffect(() => {
    const abort = new AbortController();
    active.current = true;
    async function load() {
      try {
        const c = await getContext(sourceId);
        if (abort.signal.aborted) return;
        const previous = loadDraft(key, card?.learnerQuestion);
        const legacy = !previous && card ? loadDraft(legacyKey) : undefined;
        const saved = previous ?? legacy ?? {
          id: crypto.randomUUID(), wording: '',
          targetLessonId: c.targets[0]?.id || '',
        };
        setContext(c); setDraft(saved); setError('');
        if (remember(key, saved) && legacy) remember(legacyKey);
      } catch (e) {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load this question form.');
      }
    }
    void load();
    return () => { active.current = false; abort.abort(); };
  }, [sourceId, key, legacyKey, card, attempt]);

  // Old bookmarks can still show a source result saved with this draft.
  useEffect(() => {
    if (checkingView && draft && (!contextual || !draft.checked)) router.replace(formUrl);
  }, [checkingView, contextual, draft, formUrl, router]);

  const source = context?.source;
  const needsSuggestion = !!draft && !draft.wording && !card && !checkingView && !suggestion;
  useEffect(() => {
    if (!source || !needsSuggestion) return;
    const controller = new AbortController();
    setSuggestionError('');
    const retry = retryRequested.current;
    retryRequested.current = false;
    void requestPageAi<{ suggestion: string }>('/api/questions/suggest', {
      text: source.originalText || source.acceptedTranscript || '', topicIds: source.topicIds,
    }, controller.signal, retry).then(result => {
      if (!controller.signal.aborted) setSuggestion(result.suggestion);
    }).catch(cause => {
      if (!controller.signal.aborted) setSuggestionError(cause instanceof Error ? cause.message : 'Could not suggest a question.');
    });
    return () => controller.abort();
  }, [source, suggestionRetry, needsSuggestion]);

  function update(next: Draft) {
    remember(key, next); setDraft(next); setError('');
  }
  function acceptSuggestion() {
    if (draft && !draft.wording && example) {
      update({ ...draft, wording: example, wordingChosen: true, checked: undefined });
      field.current?.focus();
      requestAnimationFrame(() => field.current?.select());
    }
  }
  function discard() {
    remember(key);
    router.replace(from);
  }
  async function save() {
    if (!draft || busy.current) return;
    const wording = draft.wording.trim();
    if (!wording) { setError('Enter your question.'); field.current?.focus(); return; }
    busy.current = true;
    setSaving(true); setError('');
    try {
      const q = await saveCoachQuestion({ id: draft.id, wording, sourceNoteId: sourceId || undefined,
        targetLessonId: contextual && draft.targetLessonId ? draft.targetLessonId : undefined });
      remember(key);
      if (!active.current) return;
      try { sessionStorage.removeItem('rally-note:question-list:undo'); } catch { /* Optional notice. */ }
      const destination = contextual && q.status === 'open' && q.targetLessonId
        ? withReturn('/lessons/' + encodeURIComponent(q.targetLessonId) + '/brief', '/questions') : '/questions';
      router.replace(destination);
    } catch (e) {
      if (!active.current) return;
      setError(e instanceof Error ? e.message : 'Could not complete the request. Your wording is still here.');
      if (contextual) {
        try { setContext(await getContext(sourceId)); } catch { /* Keep the original draft available. */ }
      }
    } finally { busy.current = false; if (active.current) setSaving(false); }
  }

  if (!context || !draft) return <main className="page-content">
    <Link href={from} className="back-link">Back to {contextual ? (fromConcept ? 'Related Concept' : 'Lesson Note') : 'My Questions'}</Link>
    {error ? <><p role="alert" className="field-error">{error}</p><button className="btn-secondary" onClick={() => setAttempt(a => a + 1)}>Try again</button></> : <p>Loading…</p>}
  </main>;

  if (checkingView && contextual && draft.checked) {
    const checked = draft.checked;
    return <main className="page-content">
      <Link href={formUrl} replace className="back-link">Back to My Question</Link>
      <h1 className="page-title">Source Check</h1>
      <section className={styles.questionContext}>
        <h2 className="section-title">Your question</h2>
        <p>{checked.wording}</p>
        {context.lesson && <p className={styles.source}>{lessonLabel(context.lesson)}</p>}
      </section>
      {checked.result.outcome === 'supported' ? <>
        <h2 className="section-title">Source answer</h2><p>{checked.result.answer}</p>
        {checked.result.citations.map(c => <div className={'card ' + styles.citation} key={c.sourceUrl}>
          {httpsLink(c.sourceUrl) ? <a className="btn-link" href={httpsLink(c.sourceUrl)} target="_blank" rel="noopener noreferrer">{[c.title, c.section].filter(Boolean).join(' · ')}</a> : <p>{c.title}</p>}
          {c.attribution && <p>{c.attribution}</p>}
          {c.adaptationNote && <p>{c.adaptationNote}</p>}
          {c.license && (httpsLink(c.licenseUrl) ? <a className="btn-link" href={httpsLink(c.licenseUrl)} target="_blank" rel="noopener noreferrer">{c.license}</a> : <p>{c.license}</p>)}
        </div>)}
      </> : <>
        <h2 className="section-title">No matching answer</h2>
        <p>No reference in the teaching library answers this question.</p><p>You can save it to ask your coach.</p>
      </>}
    </main>;
  }
  const unavailable = !!draft.targetLessonId && !context.targets.some(l => l.id === draft.targetLessonId);
  return <main className="page-content">
    <button type="button" className="back-link" onClick={() => card ? router.replace(from) : discard()} disabled={saving}>Back to {contextual ? (fromConcept ? 'Related Concept' : 'Lesson Note') : 'My Questions'}</button>
    <h1 className="page-title">{contextual ? 'My Question' : 'Add a question'}</h1>
    {context.lesson && <section><h2 className="section-title">From your lesson</h2><p className={styles.source}>{lessonLabel(context.lesson)}</p></section>}
    <form className={styles.questionForm} onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="form-group">
        <div className={styles.inputWrap}>
          <textarea ref={field} id="coach-wording" aria-label="My question" rows={4} value={draft.wording} disabled={saving}
            onChange={e => update({ ...draft, wording: e.target.value, wordingChosen: true, checked: undefined })}
            onKeyDown={e => { if (e.key === 'Tab' && !e.shiftKey && !draft.wording && example) { e.preventDefault(); acceptSuggestion(); } }}
            aria-describedby={!draft.wording && example ? 'coach-suggestion' : undefined} />
          {!draft.wording && example && <button type="button" tabIndex={-1} id="coach-suggestion" className={styles.suggestion}
            aria-label={'Use example: ' + example} onClick={acceptSuggestion}>e.g. {example}</button>}
        </div>
      </div>
      {needsSuggestion && suggestionError && <div role="status">
        <p className="error-text">Question suggestion unavailable. {suggestionError} You can still write and save your question.</p>
        <button type="button" className="btn-link" disabled={saving} onClick={() => { retryRequested.current = true; setSuggestionRetry(n => n + 1); }}>Retry suggestion</button>
      </div>}
      {contextual && <div className="form-group">
        <label htmlFor="target-lesson">Save for</label>
        <WrappingSelect id="target-lesson" value={draft.targetLessonId} disabled={saving}
          onChange={targetLessonId => update({ ...draft, targetLessonId })} options={[
            { value: '', label: 'Unassigned' },
            ...(unavailable ? [{ value: draft.targetLessonId, label: 'Previously selected lesson is unavailable', disabled: true }] : []),
            ...context.targets.map(lesson => ({ value: lesson.id, label: lessonLabel(lesson) })),
          ]} />
      </div>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="action-stack">
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save question'}</button>
        <button type="button" className="btn-secondary" onClick={discard} disabled={saving}>Cancel</button>
      </div>
    </form>
  </main>;
}

function QuestionRoute() {
  const params = useSearchParams();
  const sourceId = params.get('sourceNoteId') || '';
  const fromConcept = params.get('fromConcept') === '1' || params.get('from')?.split('?')[0].endsWith('/concept') === true;
  const fallback = sourceId ? '/notes/' + encodeURIComponent(sourceId) + (fromConcept ? '/concept' : '') : '/questions';
  const from = safeReturn(params.get('from') || params.get('returnTo'), fallback);
  const cardId = sourceId && fromConcept ? params.get('cardId') || undefined : undefined;
  const query = new URLSearchParams(params.toString());
  query.delete('view');
  const formUrl = '/questions/new' + (query.size ? '?' + query.toString() : '');
  return <QuestionForm key={JSON.stringify([sourceId, from, cardId])} sourceId={sourceId} from={from} fromConcept={fromConcept}
    cardId={cardId}
    checkingView={params.get('view') === 'source'} formUrl={formUrl} />;
}

export default function NewQuestionPage() {
  return <Suspense fallback={<main className="page-content">Loading…</main>}><QuestionRoute /></Suspense>;
}
