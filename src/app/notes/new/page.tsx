'use client';
import { useEffect, useRef, useState } from 'react';
import DatePicker from '@/components/DatePicker';
import LessonEntryFields from '@/components/LessonEntryFields';
import TutorChat from '@/components/TutorChat';
import PilotWordmark from '@/components/PilotWordmark';
import { useNoteCaptureDraft } from '@/components/useNoteCaptureDraft';
import { getAllLessons, getLesson } from '@/lib/db';
import { formatDisplayTime, todayLocal } from '@/lib/clock';
import { withReturn } from '@/lib/navigation';
import { MAX_NOTE_CHARS } from '@/lib/captureLimits';
import { AI_CLIENT_WAIT_MS, aiRequestHeaders } from '@/lib/ai-timing';
import { canCapture, captureErrors, captureOriginal, LESSON_SELECTION_MESSAGE, readSummary, type CaptureDraft } from '@/lib/noteCapture';
import { CaptureDraftChanged, CaptureLessonChanged, commitCapturedNote } from '@/lib/captureStorage';
import type { ChatMessage, Lesson } from '@/lib/types';
import styles from '../note-layout.module.css';

const emptyHistory: ChatMessage[] = [];
const emptyLesson = { time: '', coach: '', location: '' };

function selectLesson(draft: CaptureDraft, chosenLessonId: string, selectedDay: string): Partial<CaptureDraft> {
  const selection = { chosenLessonId, selectedDay, newLesson: undefined };
  if (chosenLessonId === draft.chosenLessonId) return selection;
  const chatsByLesson = { ...draft.chatsByLesson };
  if (draft.chatHistory?.length || draft.chatComposer) {
    chatsByLesson[draft.chosenLessonId || ''] = {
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
    if (!target && chatOpen && !current.chatFinished) { setChatOpen(false); return; }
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

  function inlineLessonFor(current: CaptureDraft) {
    if (current.newLesson) return current.newLesson;
    if (!current.tieToLesson || current.chosenLessonId || !lessonsReady) return undefined;
    const date = current.selectedDay || todayLocal();
    return lessons.some(lesson => lesson.date === date) ? undefined : emptyLesson;
  }

  function validate(current: CaptureDraft) {
    const issues = captureErrors({ ...current, newLesson: inlineLessonFor(current) }, lessons.find(l => l.id === current.chosenLessonId));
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
    const startedAt = Date.now();
    const timeout = window.setTimeout(() => controller.abort(), AI_CLIENT_WAIT_MS);
    try {
      const lesson = current.chosenLessonId ? await getLesson(current.chosenLessonId) : undefined;
      if (summaryRequest.current !== controller) return;
      if (current.chosenLessonId && !canCapture(lesson)) { setErrors([LESSON_SELECTION_MESSAGE]); setReload(n => n + 1); return; }
      const response = await fetch('/api/notes/summarize', {
        method: 'POST', headers: aiRequestHeaders(startedAt), signal: controller.signal,
        body: JSON.stringify({ text, review: true })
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
    const current = capture.data.current;
    if (!current || current.chatFinished) return;
    invalidateRequests();
    setErrors([]);
    setChatOpen(true);
  }

  function handleChatFinish(draftText: string, history: ChatMessage[], roundCount: number, review: ReturnType<typeof readSummary>) {
    if (!capture.data.current || capture.data.current.chatFinished) return;
    // Both draft paths receive the existing note. Reappending it here would repeat the learner's text.
    capture.update({ ...review, step: 'summary', originalText: draftText, chatFinished: true, chatHistory: history, chatRoundCount: roundCount, chatComposer: '' });
    setChatOpen(false);
  }

  function handleChatCancel() {
    // Preserve the existing draft; just close the chat panel.
    setChatOpen(false);
  }

  if (!draft) return <main className="page-content"><p role="status">Loading…</p></main>;
  const chosen = lessons.find(l => l.id === draft.chosenLessonId);
  const day = chosen?.date || draft.selectedDay || todayLocal();
  const dayLessons = lessons.filter(l => l.date === day);
  const tieToLesson = Boolean(draft.tieToLesson || draft.chosenLessonId || draft.newLesson);
  const inlineLesson = inlineLessonFor(draft);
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
    <p className={styles.meta}>Send shares this conversation with RallyNote. Review draft also shares your existing note. Live AI uses IBM watsonx.</p>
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

  const waitingForLesson = tieToLesson && !lessonsReady && !draft.newLesson;
  const selectedSuggestions = draft.includedSuggestions ?? [];
  return <main className={captureStep ? 'page-content pilot-screen pilot-capture' : 'page-content'}>
    <header className="pilot-masthead">
      <PilotWordmark />
      <button type="button" className="pilot-cancel" onClick={() => requestExit()} disabled={saving}>Cancel note</button>
    </header>
    <h1 className="page-title">{captureStep ? 'Create a Note' : 'Review AI draft'}</h1>

    {captureStep ? <>
      <div className="form-group pilot-writing">
        <label htmlFor="capture-text">What did you practice? What did your coach say?</label>
        <textarea id="capture-text" rows={5} value={draft.originalText} disabled={fieldsDisabled}
          onChange={e => change({ originalText: e.target.value })} />
      </div>
      <div className="pilot-tutor">
        {draft.chatFinished ? <p role="status">Chat complete. Review your note before saving.</p> :
          <><button type="button" className="btn-secondary" onClick={openChat} disabled={saving} aria-describedby="capture-chat-hint">
            {hasUnfinishedChat ? 'Resume chat' : 'Chat with your AI tutor (optional)'}
          </button>
          <p id="capture-chat-hint">Answer up to three follow-up questions, then review and edit your draft.</p></>}
      </div>
    </> : <>
      <p role="status">Draft ready for review. Choose what to keep, then select Save.</p>
      <details open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
        <summary>Original note</summary>
        <label htmlFor="capture-text" className="sr-only">Your original words</label>
        <textarea id="capture-text" rows={4} value={draft.originalText} disabled={fieldsDisabled}
          onChange={e => change({ originalText: e.target.value })} />
      </details>
      <div className={'form-group ' + styles.reviewFields}><label htmlFor="capture-topics">Lesson observations</label>
        <textarea id="capture-topics" rows={3} value={draft.editedPracticeTopics} disabled={fieldsDisabled}
          onChange={e => change({ editedPracticeTopics: e.target.value })} /></div>
      <div className={'form-group ' + styles.reviewFields}><label htmlFor="capture-reminders">Coach feedback</label>
        <textarea id="capture-reminders" rows={2} value={draft.editedCoachReminders} disabled={fieldsDisabled}
          onChange={e => change({ editedCoachReminders: e.target.value })} /></div>
      <fieldset className={styles.choices}><legend>AI suggestions</legend>
        {draft.aiSuggestions?.length ? <>
          <p>Select any AI contributions you want to keep.</p>
          {draft.aiSuggestions.map(line => <label key={line}><input type="checkbox" disabled={saving}
            checked={selectedSuggestions.includes(line)} onChange={e => change({ includedSuggestions: e.target.checked
              ? [...selectedSuggestions, line] : selectedSuggestions.filter(s => s !== line) })} />{line}</label>)}
        </> : <p>No AI suggestions in this draft.</p>}
      </fieldset>
    </>}

    <div className="form-group pilot-lesson-choice">
      <DatePicker id="capture-lesson-date" label="Note date" value={day} placeholder="Choose a date"
        markedDates={lessons.map(l => l.date)} markerLabel="Completed lesson" disabled={fieldsDisabled}
        onChange={date => { if (date !== day) change({ ...selectLesson(draft, '', date), tieToLesson }); }} />
      <label className={styles.lessonTie}>
        <input type="checkbox" checked={tieToLesson} disabled={saving} onChange={event =>
          change({ ...selectLesson(draft, '', day), tieToLesson: event.target.checked })} />
        Tie to a lesson
      </label>
      {waitingForLesson && !lessonError && <p role="status">Loading lessons…</p>}
      {tieToLesson && (dayLessons.length > 0 || missingLesson) && <fieldset className={styles.choices}><legend>Choose a lesson</legend>
        {dayLessons.map(l => <label key={l.id}><input type="radio" name="capture-lesson" value={l.id}
          checked={draft.chosenLessonId === l.id} disabled={saving}
          onChange={() => change(selectLesson(draft, l.id, day))} />
          <span>{formatDisplayTime(l.time)} · {l.coach} · {l.location}</span></label>)}
        <label><input type="radio" name="capture-lesson" checked={!!draft.newLesson} disabled={saving}
          onChange={() => change({ ...selectLesson(draft, '', day), newLesson: emptyLesson })} />
          Add missing lesson</label>
      </fieldset>}
      {inlineLesson && <div className={styles.inlineLesson}>
        <LessonEntryFields idPrefix="inline-lesson-" disabled={saving}
          time={inlineLesson.time} onTimeChange={time => change({ newLesson: { ...inlineLesson, time } })}
          coach={inlineLesson.coach} location={inlineLesson.location}
          onCoachChange={coach => change({ newLesson: { ...inlineLesson, coach } })}
          onLocationChange={location => change({ newLesson: { ...inlineLesson, location } })} />
        <p>The lesson and note will be saved together.</p>
      </div>}
    </div>
    {tieToLesson && lessonError && <div role="alert"><p className="field-error">{lessonError}</p>
      <button className="btn-link" type="button" onClick={() => setReload(v => v + 1)}>Retry loading lessons</button></div>}
    {capture.warning && <p className="error-text" role="status">{capture.warning}</p>}
    {[...new Set(missingLesson ? [LESSON_SELECTION_MESSAGE, ...errors] : errors)].map(message =>
      <p key={message} role="alert" className="field-error">{message}</p>)}
    {summaryError && <p className="field-error" role="alert">{summaryError}</p>}
    <div className={captureStep ? 'pilot-actions' : styles.actions}>
      <button type="button" className="btn-primary" disabled={saving || waitingForLesson} onClick={save}>
        {saving ? 'Saving…' : 'Save'}</button>
      {captureStep && <>
        <button type="button" className="btn-secondary" disabled={summaryPending || saving || waitingForLesson}
          aria-describedby="summary-ai-disclosure" onClick={summarize}>{summaryPending ? 'Generating…' : 'Generate AI summary'}</button>
        <p id="summary-ai-disclosure" className={styles.meta}>Generating a summary sends your note to RallyNote. Live AI uses IBM watsonx.</p>
      </>}
    </div>
  </main>;
}
