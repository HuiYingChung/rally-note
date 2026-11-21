'use client';
import { useEffect, useRef, useState } from 'react';
import DatePicker from '@/components/DatePicker';
import TutorChat from '@/components/TutorChat';
import PilotWordmark from '@/components/PilotWordmark';
import { useNoteCaptureDraft } from '@/components/useNoteCaptureDraft';
import { getAllLessons, getLesson } from '@/lib/db';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { withReturn } from '@/lib/navigation';
import { MAX_NOTE_CHARS } from '@/lib/captureLimits';
import { canCapture, captureErrors, captureOriginal, LESSON_SELECTION_MESSAGE, readSummary, type CaptureDraft } from '@/lib/noteCapture';
import { CaptureDraftChanged, CaptureLessonChanged, commitCapturedNote } from '@/lib/captureStorage';
import type { ChatMessage, Lesson } from '@/lib/types';
import styles from '../note-layout.module.css';

const emptyHistory: ChatMessage[] = [];

function selectLesson(draft: CaptureDraft, chosenLessonId: string, selectedDay: string): Partial<CaptureDraft> {
  const selection = { chosenLessonId, selectedDay };
  if (chosenLessonId === draft.chosenLessonId) return selection;
  const chatsByLesson = { ...draft.chatsByLesson };
  if (draft.chosenLessonId && (draft.chatHistory?.length || draft.chatComposer)) {
    chatsByLesson[draft.chosenLessonId] = {
      chatHistory: draft.chatHistory, chatRoundCount: draft.chatRoundCount, chatComposer: draft.chatComposer,
    };
  }
  const restored = chatsByLesson[chosenLessonId];
  delete chatsByLesson[chosenLessonId];
  return { ...selection, chatsByLesson, chatHistory: restored?.chatHistory,
    chatRoundCount: restored?.chatRoundCount, chatComposer: restored?.chatComposer };
}

/** Detect user preference for reduced motion — returns false on first render (SSR-safe). */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = () => setReduced(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return reduced;
}

export default function NewNotePage() {
  const reducedMotion = useReducedMotion();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [lessonError, setLessonError] = useState('');
  const [lessonsReady, setLessonsReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [summaryPending, setSummaryPending] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [saving, setSaving] = useState(false);
  const [discardTarget, setDiscardTarget] = useState('');
  const [discardError, setDiscardError] = useState('');
  const lock = useRef(false);
  const summaryRequest = useRef<AbortController | null>(null);
  const capture = useNoteCaptureDraft(requestExit);
  const { draft } = capture;

  useEffect(() => {
    let live = true;
    setLessonsReady(false);
    setLessonError('');
    getAllLessons().then(all => {
      if (!live) return;
      setLessons(all.filter(canCapture).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)));
      setLessonsReady(true);
    }).catch(() => { if (live) setLessonError('Your lessons could not be loaded. Retry to choose a lesson.'); });
    return () => { live = false; };
  }, [reload]);

  useEffect(() => () => { summaryRequest.current?.abort(); }, []);

  useEffect(() => {
    if (!lessonsReady || !draft?.selectedDay || draft.chosenLessonId) return;
    const choices = lessons.filter(lesson => lesson.date === draft.selectedDay);
    if (choices.length === 1) capture.update(selectLesson(draft, choices[0].id, draft.selectedDay), false);
  }, [lessonsReady, lessons, draft?.selectedDay, draft?.chosenLessonId, capture.update]);

  function invalidateRequests() {
    summaryRequest.current?.abort();
    summaryRequest.current = null;
    setSummaryPending(false);
  }

  function change(patch: Partial<CaptureDraft>) {
    if (lock.current) return;
    invalidateRequests();
    setSummaryError('');
    setErrors([]);
    capture.update(patch);
  }

  function requestExit(target?: string) {
    const current = capture.data.current;
    if (!current || lock.current) return;
    invalidateRequests();
    if (discardTarget) { setDiscardTarget(''); return; }
    if (chatOpen && !current.chatFinished) { setChatOpen(false); return; }
    const destination = target || current.entryContext;
    if (current.dirty) { setDiscardError(''); setDiscardTarget(destination); }
    else capture.leave(destination);
  }

  async function discard() {
    if (!discardTarget || lock.current) return;
    lock.current = true;
    setSaving(true);
    try { await capture.discard(discardTarget); }
    catch { setDiscardError('Your draft could not be discarded. Retry or keep editing.'); lock.current = false; setSaving(false); }
  }

  function validate(current: CaptureDraft) {
    const issues = captureErrors(current, lessons.find(l => l.id === current.chosenLessonId));
    setErrors(issues);
    return issues.length === 0;
  }

  async function summarize() {
    const current = capture.data.current;
    if (!current || lock.current || !validate(current)) return;
    const text = captureOriginal(current);
    if (text.length > MAX_NOTE_CHARS) {
      setSummaryError('This note is too long to summarize. Shorten it or save without AI summary.');
      return;
    }
    invalidateRequests();
    const controller = new AbortController();
    summaryRequest.current = controller;
    setSummaryError('');
    setSummaryPending(true);
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const lesson = await getLesson(current.chosenLessonId!);
      if (summaryRequest.current !== controller) return;
      if (!canCapture(lesson)) { setErrors([LESSON_SELECTION_MESSAGE]); setReload(n => n + 1); return; }
      const response = await fetch('/api/notes/summarize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ text })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => undefined);
        throw new Error(data?.error?.message || 'Could not generate a summary.');
      }
      const result = readSummary(await response.json());
      if (summaryRequest.current !== controller || controller.signal.aborted || capture.data.current !== current) return;
      capture.update({ ...result, step: 'summary' });
      setExpanded(false);
    } catch (cause) {
      if (summaryRequest.current === controller) setSummaryError(controller.signal.aborted ?
        'The summary timed out. Retry or save without AI summary.' : (cause instanceof Error ? cause.message : 'Could not generate a summary.') + ' You can retry or save without AI summary.');
    } finally {
      clearTimeout(timeout);
      if (summaryRequest.current === controller) { summaryRequest.current = null; setSummaryPending(false); }
    }
  }

  async function save() {
    const current = capture.data.current;
    if (!current || lock.current || !validate(current)) return;
    invalidateRequests();
    lock.current = true;
    setSaving(true);
    try {
      await capture.writes.current;
      const id = await commitCapturedNote(current, current.step === 'summary');
      capture.leave(withReturn('/notes/' + encodeURIComponent(id), current.entryContext));
    } catch (err) {
      if (err instanceof CaptureLessonChanged) {
        setErrors([LESSON_SELECTION_MESSAGE]);
        setReload(n => n + 1);
      } else if (err instanceof CaptureDraftChanged) {
        setErrors([err.message]);
      } else setErrors(['Your note could not be saved on this device. Your draft is still open. Retry saving.']);
      lock.current = false;
      setSaving(false);
    }
  }

  function openChat() {
    if (lock.current) return;
    // Validate lesson only (no note content required to open chat).
    const current = capture.data.current;
    if (!current || current.chatFinished) return;
    const lesson = lessons.find(l => l.id === current.chosenLessonId);
    if (!canCapture(lesson)) {
      setErrors([LESSON_SELECTION_MESSAGE]);
      return;
    }
    invalidateRequests();
    setErrors([]);
    setChatOpen(true);
  }

  function handleChatFinish(draftText: string, history: ChatMessage[], roundCount: number) {
    if (!capture.data.current || capture.data.current.chatFinished) return;
    // Both draft paths receive the existing note. Reappending it here would repeat the learner's text.
    capture.update({ originalText: draftText, chatFinished: true, chatHistory: history, chatRoundCount: roundCount, chatComposer: '' });
    setChatOpen(false);
  }

  function handleChatCancel() {
    // Preserve the existing draft; just close the chat panel.
    setChatOpen(false);
  }

  if (!draft) return <main className="page-content"><p role="status">Loading…</p></main>;
  const chosen = lessons.find(l => l.id === draft.chosenLessonId);
  const day = draft.selectedDay || chosen?.date || '';
  const dayLessons = lessons.filter(l => l.date === day);
  const label = chosen ? formatDisplayDate(chosen.date) + ' · ' + formatDisplayTime(chosen.time) : '';
  const missingLesson = lessonsReady && !!draft.chosenLessonId && !chosen;
  const fieldsDisabled = saving;
  const hasUnfinishedChat = draft.chatComposer?.trim() || draft.chatHistory?.some(turn => turn.role === 'learner');

  if (discardTarget) return <main className="page-content">
    <h1 className="page-title">Discard this note?</h1>
    <p>Your unsaved note and summary will be removed.</p>
    {discardError && <p className="field-error" role="alert">{discardError}</p>}
    <div className={styles.actions}>
      <button type="button" className="btn-primary" disabled={saving} onClick={() => setDiscardTarget('')}>Keep editing</button>
      <button type="button" className="btn-danger" disabled={saving} onClick={discard}>Discard note</button>
    </div>
  </main>;

  const captureStep = draft.step === 'capture';

  // Chat view — open inside the existing capture layout.
  if (chatOpen && captureStep && !draft.chatFinished) return <main className="page-content pilot-screen pilot-capture">
    <header className="pilot-masthead">
      <PilotWordmark />
      <button type="button" className="pilot-cancel" onClick={handleChatCancel} disabled={saving}>Back to note</button>
    </header>
    <h1 className="page-title">Chat with your AI tutor</h1>
    <TutorChat
      existingText={draft.originalText}
      history={draft.chatHistory ?? emptyHistory}
      roundCount={draft.chatRoundCount ?? 0}
      composer={draft.chatComposer ?? ''}
      onChange={capture.update}
      runChatFinish={capture.runChatFinish}
      onFinish={handleChatFinish}
      onCancel={handleChatCancel}
      disabled={saving}
      reducedMotion={reducedMotion}
    />
  </main>;

  const manualSave = <button type="button" className="btn-primary" disabled={saving || !lessonsReady} onClick={save}>
    {saving ? 'Saving…' : 'Save note'}</button>;
  const generateSummary = <button type="button" className="btn-secondary" disabled={summaryPending || saving || !lessonsReady} onClick={summarize}>
    {summaryPending ? 'Generating…' : 'Generate AI summary'}</button>;

  return <main className={captureStep ? 'page-content pilot-screen pilot-capture' : 'page-content'}>
    {captureStep && <header className="pilot-masthead">
      <PilotWordmark />
      <button type="button" className="pilot-cancel" onClick={() => requestExit()} disabled={saving}>Cancel note</button>
    </header>}
    <h1 className="page-title">{draft.step === 'summary' ? 'Review / Edit AI Summary' : 'Create Lesson Note'}</h1>

    {(captureStep || !chosen) ? <div className={captureStep ? 'form-group pilot-lesson-choice' : 'form-group'}>
      <DatePicker id="capture-lesson-date" label="Choose a lesson" value={day} placeholder="Choose a lesson"
        markedDates={lessons.map(l => l.date)} markerLabel="Completed lesson" disabled={fieldsDisabled || !lessonsReady}
        onChange={date => {
          const options = lessons.filter(l => l.date === date);
          change(selectLesson(draft, options.length === 1 ? options[0].id : '', date));
        }} />
      {day && lessonsReady && !dayLessons.length && <p role="status">{formatDisplayDate(day)} · No completed lessons.</p>}
      {dayLessons.length > 1 && <fieldset className={captureStep ? 'pilot-times' : undefined}><legend>Choose a time</legend>
        {dayLessons.map(l => <label key={l.id}><input type="radio" name="capture-lesson" value={l.id}
          checked={draft.chosenLessonId === l.id} disabled={fieldsDisabled} onChange={() => change(selectLesson(draft, l.id, day))} />
          <span><time dateTime={l.time}>{formatDisplayTime(l.time)}</time> · {l.coach} · {l.location}</span></label>)}
      </fieldset>}
      {chosen && dayLessons.length <= 1 && <p>{label} · {chosen.coach} · {chosen.location}</p>}
    </div> : <p className={styles.meta}>{label}</p>}

    {lessonError && <div role="alert"><p className="field-error">{lessonError}</p>
      <button className="btn-link" type="button" onClick={() => setReload(v => v + 1)}>Retry loading lessons</button></div>}
    {capture.warning && <p className="error-text" role="status">{capture.warning}</p>}
    {[...new Set(missingLesson ? [LESSON_SELECTION_MESSAGE, ...errors] : errors)].map(message =>
      <p key={message} role="alert" className="field-error">
        {message}
      </p>)}

    {captureStep && <section className="form-group pilot-writing" aria-labelledby="capture-writing-heading">
      <h2 id="capture-writing-heading"><label htmlFor="capture-text">Lesson notes</label></h2>
      <p id="capture-prompts">What did you practice? What did your coach say?</p>
      <textarea id="capture-text" aria-describedby="capture-prompts" rows={4} value={draft.originalText}
        disabled={fieldsDisabled} onChange={e => change({ originalText: e.target.value })} />
    </section>}
    {draft.step === 'summary' ? <>
      <button type="button" className="btn-link" aria-expanded={expanded} aria-controls="capture-original"
        onClick={() => setExpanded(!expanded)}>Original notes</button>
      {expanded && <p id="capture-original" className={styles.prose}>{captureOriginal(draft)}</p>}
      {errors.includes('Add lesson notes before saving.') && <button type="button" className="btn-link" onClick={() => change({ step: 'capture' })}>Edit lesson notes</button>}
      <div className={'form-group ' + styles.reviewFields}><label htmlFor="capture-topics">Practice topics</label>
        <textarea id="capture-topics" rows={3} value={draft.editedPracticeTopics} disabled={fieldsDisabled}
          onChange={e => change({ editedPracticeTopics: e.target.value })} /></div>
      <div className={'form-group ' + styles.reviewFields}><label htmlFor="capture-reminders">Coach reminders</label>
        <textarea id="capture-reminders" rows={3} value={draft.editedCoachReminders} disabled={fieldsDisabled}
          onChange={e => change({ editedCoachReminders: e.target.value })} /></div>
    </> : captureStep ? <div className="pilot-tutor">
      {draft.chatFinished ? <p role="status">Chat complete. Review your note before saving.</p> : <>
        <button type="button" className="btn-secondary" aria-describedby="capture-chat-hint"
          onClick={openChat} disabled={saving || !lessonsReady}>
          {hasUnfinishedChat ? 'Resume chat (optional)' : 'Chat with your AI tutor (optional)'}
        </button>
        <p id="capture-chat-hint">Answer up to three follow-up questions, then turn your chat into a note you can edit.</p>
      </>}
      {summaryError && <p className="field-error" role="alert">{summaryError}</p>}
    </div> : <>
      {summaryError && <p className="field-error" role="alert">{summaryError}</p>}
    </>}

    <div className={captureStep ? 'pilot-actions' : styles.actions}>
      {draft.step === 'summary'
        ? <button type="button" className="btn-primary" onClick={save} disabled={saving || !lessonsReady}>{saving ? 'Saving…' : 'Save note'}</button>
        : <>{manualSave}{generateSummary}</>}
      {!captureStep && <button type="button" className="btn-secondary"
        onClick={() => requestExit()} disabled={saving}>Cancel note</button>}
    </div>
  </main>;
}
