'use client';
import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getAllLessons, saveNote, getLesson } from '@/lib/db';
import type { Lesson, LessonNote } from '@/lib/types';
import { now, formatDisplayDate, formatDisplayTime } from '@/lib/clock';

type Step = 'pick-lesson' | 'capture' | 'transcript' | 'summary';

function uid() {
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function NewNoteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initLessonId = searchParams.get('lessonId') ?? '';

  const [step, setStep] = useState<Step>(initLessonId ? 'capture' : 'pick-lesson');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [chosenLessonId, setChosenLessonId] = useState(initLessonId);
  const [chosenLesson, setChosenLesson] = useState<Lesson | null>(null);
  const [originalText, setOriginalText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [practiceTopics, setPracticeTopics] = useState('');
  const [coachReminders, setCoachReminders] = useState('');
  const [inlineErrors, setInlineErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const [originalExpanded, setOriginalExpanded] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');

  // Voice recording
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    getAllLessons().then(ls => {
      const completed = ls.filter(l => l.status === 'completed').sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
      setLessons(completed);
    });
  }, []);

  useEffect(() => {
    if (chosenLessonId) {
      getLesson(chosenLessonId).then(l => setChosenLesson(l ?? null));
    }
  }, [chosenLessonId]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopTracks();
      if (elapsedRef.current) clearInterval(elapsedRef.current);
    };
  }, []);

  function stopTracks() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }

  async function startRecording() {
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.start();
      setRecording(true);
      setElapsed(0);
      elapsedRef.current = setInterval(() => setElapsed(s => s + 1), 1000);
    } catch {
      setMicError('Microphone access denied. You can type your notes instead.');
    }
  }

  async function stopAndTranscribe() {
    if (!mediaRecorderRef.current) return;
    setRecording(false);
    if (elapsedRef.current) clearInterval(elapsedRef.current);

    await new Promise<void>(resolve => {
      mediaRecorderRef.current!.onstop = () => resolve();
      mediaRecorderRef.current!.stop();
    });
    stopTracks();

    setTranscribing(true);
    try {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      const formData = new FormData();
      formData.append('audio', blob, 'recording.webm');
      const res = await fetch('/api/voice/transcribe', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.transcript) {
        setTranscript(data.transcript);
        setStep('transcript');
      } else {
        setMicError('No speech recognized. Please type your notes or try again.');
      }
    } catch {
      setMicError('Transcription failed. Please type your notes instead.');
    } finally {
      setTranscribing(false);
    }
  }

  function cancelRecording() {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (elapsedRef.current) clearInterval(elapsedRef.current);
    }
    stopTracks();
    // If we have a previous transcript, go back to transcript step
    if (transcript) {
      setStep('transcript');
    }
    // Otherwise stay on capture
  }

  async function generateSummary() {
    const textToSummarize = transcript || originalText;
    if (!textToSummarize.trim()) {
      setSummaryError('Enter lesson notes or record your voice.');
      return;
    }
    setSummaryError('');
    setSummaryLoading(true);
    try {
      const res = await fetch('/api/notes/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToSummarize }),
      });
      const data = await res.json();
      if (data.practiceTopics && data.coachReminders) {
        setPracticeTopics(Array.isArray(data.practiceTopics) ? data.practiceTopics.join(', ') : data.practiceTopics);
        setCoachReminders(Array.isArray(data.coachReminders) ? data.coachReminders.join('\n') : data.coachReminders);
        setStep('summary');
      } else {
        setSummaryError('Could not generate summary. You can save without it.');
      }
    } catch {
      setSummaryError('Network error. You can save without AI summary.');
    } finally {
      setSummaryLoading(false);
    }
  }

  function validateForSave(): string[] {
    const errs: string[] = [];
    if (!chosenLessonId) errs.push('Choose a lesson date and time.');
    const text = transcript || originalText;
    if (!text.trim()) errs.push('Enter lesson notes or record your voice.');
    return errs;
  }

  async function handleSave() {
    const errs = validateForSave();
    if (errs.length > 0) { setInlineErrors(errs); return; }
    if (saving) return;
    setSaving(true);
    const ts = now().getTime();
    const note: LessonNote = {
      id: uid(),
      lessonId: chosenLessonId,
      kind: 'regular',
      originalText: transcript || originalText,
      acceptedTranscript: transcript || undefined,
      practiceTopics,
      coachReminders,
      topicIds: [],
      createdAt: ts,
      updatedAt: ts,
    };
    await saveNote(note);
    router.push(`/notes/${note.id}`);
  }

  function isDirty() {
    return !!(originalText.trim() || transcript.trim() || practiceTopics.trim() || coachReminders.trim());
  }

  function handleCancel() {
    if (isDirty()) {
      setShowDiscard(true);
    } else {
      router.push('/notes');
    }
  }

  // Group completed lessons by date
  const lessonsByDate = lessons.reduce((acc, l) => {
    if (!acc[l.date]) acc[l.date] = [];
    acc[l.date].push(l);
    return acc;
  }, {} as Record<string, Lesson[]>);

  if (showDiscard) {
    return (
      <div className="page-content">
        <h1 className="page-title">Discard this note?</h1>
        <p style={{ color: '#57606a', marginBottom: 20 }}>Your unsaved notes will be lost.</p>
        <button className="btn-primary" onClick={() => setShowDiscard(false)}>Keep editing</button>
        <button className="btn-danger" onClick={() => router.push('/notes')}>Discard note</button>
      </div>
    );
  }

  return (
    <div className="page-content">
      <button className="back-link" onClick={handleCancel} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
        ← Cancel
      </button>
      <h1 className="page-title">Create Lesson Note</h1>

      {/* Step: Pick lesson */}
      {step === 'pick-lesson' && (
        <div>
          <div className="form-group">
            <label htmlFor="lessonPick">Choose a lesson</label>
            <select
              id="lessonPick"
              value={chosenLessonId}
              onChange={e => { setChosenLessonId(e.target.value); if (e.target.value) setStep('capture'); }}
            >
              <option value="">Select a completed lesson…</option>
              {Object.entries(lessonsByDate)
                .sort(([a], [b]) => b.localeCompare(a))
                .map(([date, dayLessons]) =>
                  dayLessons.length === 1 ? (
                    <option key={dayLessons[0].id} value={dayLessons[0].id}>
                      {formatDisplayDate(date)} · {formatDisplayTime(dayLessons[0].time)} — {dayLessons[0].coach}
                    </option>
                  ) : (
                    dayLessons.map(l => (
                      <option key={l.id} value={l.id}>
                        {formatDisplayDate(date)} · {formatDisplayTime(l.time)} — {l.coach} @ {l.location}
                      </option>
                    ))
                  )
                )
              }
            </select>
          </div>
          {lessons.length === 0 && (
            <p style={{ color: '#57606a', fontSize: 14 }}>No completed lessons found.</p>
          )}
        </div>
      )}

      {/* Step: Capture */}
      {(step === 'capture' || step === 'transcript') && (
        <div>
          {chosenLesson && (
            <div className="card" style={{ marginBottom: 12 }}>
              <p style={{ fontSize: 13, fontWeight: 600 }}>
                {formatDisplayDate(chosenLesson.date)} · {formatDisplayTime(chosenLesson.time)}
              </p>
              <p style={{ fontSize: 13, color: '#57606a' }}>{chosenLesson.coach} · {chosenLesson.location}</p>
              <button className="btn-link" onClick={() => { setChosenLessonId(''); setStep('pick-lesson'); }}>
                Change lesson
              </button>
            </div>
          )}

          {step === 'capture' && (
            <div>
              <div className="form-group">
                <label htmlFor="originalText">What did you practice?</label>
                <textarea
                  id="originalText"
                  value={originalText}
                  onChange={e => setOriginalText(e.target.value)}
                  rows={4}
                  placeholder=""
                />
              </div>
              <div className="form-group">
                <label htmlFor="coachText">What did your coach say?</label>
                <textarea
                  id="coachText"
                  value={coachReminders}
                  onChange={e => setCoachReminders(e.target.value)}
                  rows={3}
                  placeholder=""
                />
              </div>

              {micError && <p className="field-error" role="alert">{micError}</p>}
              {inlineErrors.map((e, i) => <p key={i} className="field-error" role="alert">{e}</p>)}

              {!recording ? (
                <button className="btn-secondary" onClick={startRecording}>Record voice</button>
              ) : (
                <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ color: '#cf222e', fontWeight: 600 }}>⏺ {elapsed}s</span>
                  <button className="btn-primary" style={{ flex: 1 }} onClick={stopAndTranscribe} disabled={transcribing}>
                    {transcribing ? 'Transcribing…' : 'Stop and transcribe'}
                  </button>
                  <button className="btn-secondary" style={{ width: 'auto', padding: '8px 12px' }} onClick={cancelRecording}>
                    Cancel
                  </button>
                </div>
              )}

              {summaryError && <p className="field-error" role="alert">{summaryError}</p>}
              <button className="btn-secondary" onClick={generateSummary} disabled={summaryLoading}>
                {summaryLoading ? 'Generating…' : 'Generate AI summary'}
              </button>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save without AI summary'}
              </button>
            </div>
          )}

          {step === 'transcript' && (
            <div>
              <div className="form-group">
                <label htmlFor="transcript">Review / Edit Transcript</label>
                <textarea
                  id="transcript"
                  value={transcript}
                  onChange={e => setTranscript(e.target.value)}
                  rows={6}
                />
                {!transcript.trim() && <p className="field-error">Enter a transcript or re-record.</p>}
              </div>
              <button className="btn-secondary" onClick={() => { setTranscript(''); setStep('capture'); }}>
                Re-record
              </button>
              {summaryError && <p className="field-error" role="alert">{summaryError}</p>}
              <button className="btn-secondary" onClick={generateSummary} disabled={summaryLoading}>
                {summaryLoading ? 'Generating…' : 'Generate AI summary'}
              </button>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save without AI summary'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step: Summary review */}
      {step === 'summary' && (
        <div>
          {chosenLesson && (
            <div className="card" style={{ marginBottom: 12 }}>
              <p style={{ fontSize: 13, fontWeight: 600 }}>
                {formatDisplayDate(chosenLesson.date)} · {formatDisplayTime(chosenLesson.time)}
              </p>
            </div>
          )}

          {/* Original notes disclosure */}
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 12 }}>
            <button
              onClick={() => setOriginalExpanded(e => !e)}
              style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14 }}
              aria-expanded={originalExpanded}
            >
              <span style={{ fontWeight: 600 }}>Original notes</span>
              <span aria-hidden="true">{originalExpanded ? '▲' : '▼'}</span>
            </button>
            {originalExpanded && (
              <div style={{ padding: '0 12px 12px', borderTop: '1px solid #e5e7eb' }}>
                <p style={{ fontSize: 14, color: '#57606a', marginTop: 8 }}>{transcript || originalText || '(empty)'}</p>
              </div>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="practiceTopics">Practice topics</label>
            <textarea id="practiceTopics" value={practiceTopics} onChange={e => setPracticeTopics(e.target.value)} rows={3} />
          </div>
          <div className="form-group">
            <label htmlFor="coachRemindersSum">Coach reminders</label>
            <textarea id="coachRemindersSum" value={coachReminders} onChange={e => setCoachReminders(e.target.value)} rows={3} />
          </div>

          {inlineErrors.map((e, i) => <p key={i} className="field-error" role="alert">{e}</p>)}

          <button className="btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save note'}
          </button>
          <button className="btn-secondary" onClick={handleCancel}>Cancel note</button>
        </div>
      )}
    </div>
  );
}

export default function NewNotePage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <NewNoteContent />
    </Suspense>
  );
}
