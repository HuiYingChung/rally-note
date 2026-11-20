'use client';
import { useEffect, useRef, useState } from 'react';
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS } from '@/lib/captureLimits';
import { startPcmRecorder } from '@/lib/browserRecording';
import styles from '@/app/notes/note-layout.module.css';

export default function CaptureRecording({ lessonLabel, onCancel, onTranscript }:
  { lessonLabel: string; onCancel: () => void; onTranscript: (text: string, fixture: boolean) => void }) {
  const [phase, setPhase] = useState<'starting' | 'recording' | 'transcribing' | 'failed'>('starting');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [needsActivation, setNeedsActivation] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const recording = useRef<Blob | null>(null);
  const request = useRef<AbortController | null>(null);
  const submitted = useRef(false);
  const accept = useRef(onTranscript);
  accept.current = onTranscript;

  async function transcribe(blob: Blob) {
    if (submitted.current) return;
    submitted.current = true;
    setPhase('transcribing');
    setError('');
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      if (blob.size > MAX_AUDIO_BYTES) throw new Error('Recording is too large. Record a shorter clip or type your notes.');
      const data = new FormData();
      data.append('audio', blob, 'lesson.wav');
      const response = await fetch('/api/voice/transcribe', { method: 'POST', body: data, signal: controller.signal });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const fallback = response.status === 429 ? 'The transcription limit has been reached. Try again later or type your notes.'
          : 'Transcription is unavailable. Retry or type your notes.';
        throw new Error(typeof result?.error?.message === 'string' ? result.error.message : fallback);
      }
      if (typeof result?.transcript !== 'string') throw new Error('Transcription is unavailable. Retry or type your notes.');
      if (!result.transcript.trim()) throw new Error('No speech recognized. Record again or type your notes.');
      if (request.current === controller && !controller.signal.aborted) accept.current(result.transcript, result.fixture === true);
    } catch (cause) {
      if (request.current === controller) {
        submitted.current = false; // A new attempt requires an explicit Retry or re-record.
        setError(controller.signal.aborted ? 'Transcription timed out. Retry or type your notes.' :
          cause instanceof Error ? cause.message : 'Transcription is unavailable. Retry or type your notes.');
        setPhase('failed');
      }
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }

  useEffect(() => {
    const capture = new AbortController();
    let media: MediaStream | undefined;
    let audio: AudioContext | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let limitTimer: ReturnType<typeof setTimeout> | undefined;
    stop.current = null;
    submitted.current = false;
    recording.current = null;
    setError('');
    setElapsed(0);
    setNeedsActivation(false);
    setPhase('starting');

    function release() {
      clearInterval(timer);
      clearTimeout(limitTimer);
      stop.current = null;
      media?.getTracks().forEach(track => track.stop());
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
      context.current = null;
    }
    function failure(message: string) {
      release();
      if (!capture.signal.aborted) { setError(message); setPhase('failed'); }
    }
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined' ||
            typeof AudioWorkletNode === 'undefined') throw new Error('Audio capture is unavailable in this browser. You can type your notes.');
        media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
        if (capture.signal.aborted) { media.getTracks().forEach(track => track.stop()); return; }
        audio = new AudioContext();
        context.current = audio;
        if (audio.state !== 'running') {
          setNeedsActivation(true);
          await audio.resume();
          if (capture.signal.aborted) return;
          setNeedsActivation(false);
        }
        const finish = await startPcmRecorder(audio, media, MAX_AUDIO_SECONDS, capture.signal,
          blob => {
            release();
            if (capture.signal.aborted) return;
            recording.current = blob;
            void transcribe(blob);
          },
          () => failure('No audio was captured. Record again or type your notes.'),
        );
        if (capture.signal.aborted) return;
        stop.current = finish;
        const started = performance.now();
        timer = setInterval(() => setElapsed(Math.min(MAX_AUDIO_SECONDS, Math.floor((performance.now() - started) / 1000))), 250);
        // The audio thread independently caps the clip if the browser throttles timers.
        limitTimer = setTimeout(finish, MAX_AUDIO_SECONDS * 1000);
        setPhase('recording');
      } catch (cause) {
        if (capture.signal.aborted) return;
        const denied = cause instanceof Error && ['NotAllowedError', 'SecurityError'].includes(cause.name);
        failure(denied ? 'Microphone access denied. You can type your notes instead.'
          : cause instanceof Error && cause.message.startsWith('Audio capture is unavailable') ? cause.message
          : 'Recording is unavailable. Record again or type your notes.');
      }
    }
    void start();
    return () => {
      capture.abort();
      const pending = request.current;
      request.current = null;
      pending?.abort();
      release();
      recording.current = null;
    };
  }, [attempt]);

  return <section aria-labelledby="record-heading">
    <h1 id="record-heading" className="page-title">Record Voice Note</h1>
    <p className={styles.meta}>{lessonLabel}</p>
    {(phase === 'starting' || phase === 'recording') && <p>Recording stops automatically at {MAX_AUDIO_SECONDS} seconds.</p>}
    {phase === 'starting' && !needsActivation && <p role="status">Waiting for microphone access…</p>}
    {phase === 'recording' &&
      <p role="timer" className={styles.recordingTimer} aria-label={`Recording duration: ${elapsed} seconds`}>Recording · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} / {Math.floor(MAX_AUDIO_SECONDS / 60)}:{String(MAX_AUDIO_SECONDS % 60).padStart(2, '0')}</p>
    }
    {phase === 'transcribing' && <p role="status">Transcribing…</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className={styles.actions}>
      {phase === 'starting' && needsActivation &&
        <button type="button" className="btn-primary" onClick={() => { void context.current?.resume().catch(() => {}); }}>Start recording</button>}
      {phase === 'recording' &&
        <button type="button" className="btn-primary" onClick={() => { setPhase('transcribing'); stop.current?.(); }}>Stop and transcribe</button>}
      {phase === 'failed' && <>
        {recording.current && <button type="button" className="btn-secondary" onClick={() => {
          if (recording.current) void transcribe(recording.current);
        }}>Retry transcription</button>}
        <button type="button" className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Record again</button>
      </>}
      <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
    </div>
  </section>;
}
