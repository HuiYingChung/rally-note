'use client';
import { useEffect, useRef, useState } from 'react';
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS } from '@/lib/captureLimits';

const audioFormats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];

export default function CaptureRecording({ lessonLabel, onCancel, onTranscript }:
  { lessonLabel: string; onCancel: () => void; onTranscript: (text: string, fixture: boolean) => void }) {
  const [phase, setPhase] = useState<'starting' | 'recording' | 'transcribing' | 'failed'>('starting');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const device = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recording = useRef<Blob | null>(null);
  const current = useRef(false);
  const request = useRef<AbortController | null>(null);
  const requesting = useRef(false);
  const accept = useRef(onTranscript);
  accept.current = onTranscript;

  async function transcribe(blob: Blob) {
    if (requesting.current) return;
    requesting.current = true;
    setPhase('transcribing');
    setError('');
    const ctrl = new AbortController();
    request.current = ctrl;
    const timer = window.setTimeout(() => ctrl.abort(), 30000);
    try {
      if (!blob.size) throw new Error('No audio was recorded. Record again or type your notes.');
      if (blob.size > MAX_AUDIO_BYTES) throw new Error('Recording is too large. Record a shorter clip or type your notes.');
      const data = new FormData();
      const extension = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      data.append('audio', blob, 'lesson.' + extension);
      const response = await fetch('/api/voice/transcribe', { method: 'POST', body: data, signal: ctrl.signal });
      if (!response.ok) throw new Error('Transcription is unavailable. Retry or type your notes.');
      const result = await response.json();
      if (typeof result.transcript !== 'string') throw new Error('Transcription is unavailable. Retry or type your notes.');
      if (!result.transcript.trim()) throw new Error('No speech recognized. Record again or type your notes.');
      if (current.current && !ctrl.signal.aborted) accept.current(result.transcript, result.fixture === true);
    } catch (err) {
      if (current.current) {
        setError(ctrl.signal.aborted ? 'Transcription timed out. Retry or type your notes.' :
          err instanceof Error ? err.message : 'Transcription is unavailable. Retry or type your notes.');
        setPhase('failed');
      }
    } finally {
      clearTimeout(timer);
      requesting.current = false;
    }
  }

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setInterval>;
    current.current = true;
    recording.current = null;
    setError('');
    setElapsed(0);
    setPhase('starting');
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          throw new Error('Recording is unavailable in this browser. You can type your notes.');
        }
        const mimeType = audioFormats.find(mime => MediaRecorder.isTypeSupported(mime));
        if (!mimeType) throw new Error('This browser does not support a compatible audio format. You can type your notes.');
        const media = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!live) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        const recorder = new MediaRecorder(media, { mimeType });
        device.current = recorder;
        const chunks: Blob[] = [];
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onstop = () => {
          clearInterval(timer);
          media.getTracks().forEach(track => track.stop());
          if (!live) return;
          const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
          recording.current = blob;
          void transcribe(blob);
        };
        recorder.onerror = () => {
          recorder.onstop = null;
          if (recorder.state !== 'inactive') recorder.stop();
          media.getTracks().forEach(track => track.stop());
          clearInterval(timer);
          if (live) { setError('Recording stopped unexpectedly. Record again or type your notes.'); setPhase('failed'); }
        };
        recorder.start();
        const started = Date.now();
        timer = setInterval(() => {
          const seconds = Math.floor((Date.now() - started) / 1000);
          setElapsed(seconds);
          if (seconds >= MAX_AUDIO_SECONDS && recorder.state === 'recording') { setPhase('transcribing'); recorder.stop(); }
        }, 500);
        setPhase('recording');
      } catch (err) {
        if (!live) return;
        stream.current?.getTracks().forEach(track => track.stop());
        const denied = err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        setError(denied ? 'Microphone access denied. You can type your notes instead.' :
          err instanceof Error && err.message.startsWith('This browser') ? err.message : 'Recording is unavailable. You can type your notes.');
        setPhase('failed');
      }
    }
    void start();
    return () => {
      live = false;
      current.current = false;
      request.current?.abort();
      clearInterval(timer);
      if (device.current) {
        device.current.onstop = null;
        device.current.onerror = null;
        if (device.current.state !== 'inactive') device.current.stop();
      }
      stream.current?.getTracks().forEach(track => track.stop());
      device.current = null;
      stream.current = null;
      recording.current = null;
    };
  }, [attempt]);

  return <section aria-labelledby="record-heading">
    <h1 id="record-heading" className="page-title">Record Voice Note</h1>
    <p>{lessonLabel}</p>
    {phase === 'starting' && <p role="status">Waiting for microphone access…</p>}
    {phase === 'recording' && <>
      <p aria-label="Recording duration">Recording · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</p>
      <button type="button" className="btn-primary" onClick={() => {
        if (device.current?.state === 'recording') { setPhase('transcribing'); device.current.stop(); }
      }}>Stop and transcribe</button>
    </>}
    {phase === 'transcribing' && <p role="status">Transcribing…</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {phase === 'failed' && <>
      {recording.current && <button type="button" className="btn-secondary" onClick={() => {
        if (recording.current) void transcribe(recording.current);
      }}>Retry transcription</button>}
      <button type="button" className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Record again</button>
    </>}
    <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
  </section>;
}
