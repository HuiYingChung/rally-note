'use client';
import { useEffect, useId, useRef, useState } from 'react';
import DatePicker from '@/components/DatePicker';
import WrappingSelect from '@/components/WrappingSelect';
import { formatDisplayTime, todayLocal } from '@/lib/clock';
import { getAnswerDestinations, saveQuestionAnswer } from '@/lib/question-store';
import type { CoachQuestion } from '@/lib/types';
import styles from './questions.module.css';

type Destinations = Awaited<ReturnType<typeof getAnswerDestinations>>;
type Mode = 'answer' | 'tie';

export default function QuestionAnswer({ question, disabled }: { question: CoachQuestion; disabled: boolean }) {
  const [mode, setMode] = useState<Mode>();
  const [answer, setAnswer] = useState('');
  const [targets, setTargets] = useState<Destinations>();
  const [day, setDay] = useState('');
  const [lessonChoice, setLessonChoice] = useState('');
  const [noteChoice, setNoteChoice] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const answerField = useRef<HTMLTextAreaElement>(null);
  const uid = useId();
  const busy = disabled || saving;
  const lessons = targets?.lessons.filter(lesson => lesson.date === day) || [];
  const lessonId = lessons.length === 1 ? lessons[0].id : lessonChoice;
  const notes = targets?.notes.filter(note => note.lessonId === lessonId) || [];
  const noteId = notes.length === 1 ? notes[0].id : noteChoice;
  const dates = targets?.lessons.map(lesson => lesson.date) || [];
  const today = todayLocal();

  useEffect(() => {
    if (mode) answerField.current?.focus();
    else opener.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (mode !== 'tie') return;
    let active = true;
    void getAnswerDestinations().then(data => {
      if (active) setTargets(data);
    }).catch(() => { if (active) setError('The lesson calendar could not be loaded. Try again.'); });
    return () => { active = false; };
  }, [mode, attempt]);

  function open(next: Mode, button: HTMLButtonElement) {
    opener.current = button;
    setMode(next);
    setAnswer(question.answer || '');
    setDay(''); setLessonChoice(''); setNoteChoice(''); setTargets(undefined);
    setError(''); setNotice('');
  }

  function close() {
    setMode(undefined);
  }

  async function save() {
    if (savingRef.current) return;
    if (mode === 'tie' && (!lessonId || (notes.length > 0 && !noteId))) {
      setError('Select a lesson and its note before saving.');
      return;
    }
    savingRef.current = true;
    setSaving(true); setError('');
    try {
      await saveQuestionAnswer(question.id, answer, mode === 'tie' ? { lessonId, noteId } : undefined);
      setNotice(mode === 'tie' ? 'Question and answer saved to the lesson note.' : 'Answer saved.');
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The answer could not be saved. Try again.');
    } finally { setSaving(false); savingRef.current = false; }
  }

  return <div className={styles.answer}>
    <div className={styles.answerActions}>
      <button className="btn-link" type="button" aria-expanded={mode === 'answer'} disabled={busy || !!mode}
        onClick={event => open('answer', event.currentTarget)}>{question.answer ? 'Edit answer' : 'Answer'}</button>
      <button className="btn-link" type="button" aria-expanded={mode === 'tie'} disabled={busy || !!mode}
        onClick={event => open('tie', event.currentTarget)}>Tie to a lesson</button>
    </div>
    {mode && <form className={styles.answerForm} aria-label={mode === 'tie' ? 'Tie to a lesson' : 'Answer question'}
      onSubmit={event => { event.preventDefault(); void save(); }}>
      <div>
        <label htmlFor={uid + '-answer'}>Coach’s answer</label>
        <textarea id={uid + '-answer'} ref={answerField} required rows={3} value={answer} disabled={busy}
          onChange={event => setAnswer(event.target.value)} />
      </div>
      {mode === 'tie' && (!targets ? (error
        ? <button type="button" className="btn-link" onClick={() => { setError(''); setAttempt(a => a + 1); }}>Retry lesson calendar</button>
        : <p role="status">Loading lessons…</p>) : !dates.length ? <p>No lessons available. Add a lesson to save the question and answer to its note.</p> : <>
        <DatePicker label="Lesson date" markedDates={dates} markerLabel="Lesson" value={day} disabled={busy}
          initialMonth={dates.find(date => date >= today) || dates[dates.length - 1]}
          onChange={date => { setDay(date); setLessonChoice(''); setNoteChoice(''); setError(''); }} />
        {day && (lessons.length ? <div>
          <label htmlFor={uid + '-lesson'}>Lesson</label>
          <WrappingSelect id={uid + '-lesson'} value={lessonId} disabled={busy} options={[
            ...(lessons.length > 1 ? [{ value: '', label: 'Choose a lesson' }] : []),
            ...lessons.map(lesson => ({ value: lesson.id, label: [formatDisplayTime(lesson.time), lesson.coach, lesson.location].filter(Boolean).join(' · ') })),
          ]} onChange={value => { setLessonChoice(value); setNoteChoice(''); setError(''); }} />
        </div> : <p>No lessons on this date. Choose a marked date.</p>)}
        {lessonId && (notes.length ? <div>
          <label htmlFor={uid + '-note'}>Note</label>
          <WrappingSelect id={uid + '-note'} disabled={busy} value={noteId} options={[
            ...(notes.length > 1 ? [{ value: '', label: 'Choose a note' }] : []),
            ...notes.map((note, i) => ({ value: note.id, label: notes.length === 1 ? note.label : (i + 1) + '. ' + note.label })),
          ]} onChange={value => { setNoteChoice(value); setError(''); }} />
        </div> : <p>This will create a note for the selected lesson.</p>)}
      </>)}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="action-stack">
        <button className="btn-primary" type="submit" disabled={busy || (mode === 'tie' && (!lessonId || (!!notes.length && !noteId)))}>
          {saving ? 'Saving…' : mode === 'tie' ? 'Save to note' : 'Save answer'}
        </button>
        <button className="btn-secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
      </div>
    </form>}
    {notice && <p role="status" className={styles.source}>{notice}</p>}
  </div>;
}
