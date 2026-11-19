'use client';
import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { getLesson, saveLesson, saveCancellation, saveNote, getAllQuestions, saveQuestion, saveLink } from '@/lib/db';
import type { Lesson, Cancellation, LessonNote, CoachQuestion, NoteQuestionLink } from '@/lib/types';
import { now, formatDisplayDate, formatDisplayTime } from '@/lib/clock';

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function CancelLessonPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const router = useRouter();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getLesson(lessonId).then(l => { setLesson(l ?? null); setLoading(false); });
  }, [lessonId]);

  async function handleSave() {
    if (!lesson || saving) return;
    setSaving(true);
    const ts = now().getTime();

    // Create archive note with any open questions targeting this lesson
    const questions = await getAllQuestions();
    const targetedQ = questions.filter(q => q.targetLessonId === lessonId && q.status === 'open');

    let archiveNoteId: string | undefined;
    if (targetedQ.length > 0) {
      archiveNoteId = uid('note-cancel');
      const archiveNote: LessonNote = {
        id: archiveNoteId,
        lessonId,
        kind: 'cancelled',
        originalText: '',
        practiceTopics: '',
        coachReminders: '',
        topicIds: [],
        createdAt: ts,
        updatedAt: ts,
      };
      await saveNote(archiveNote);
      // Link questions to archive note
      for (const q of targetedQ) {
        const link: NoteQuestionLink = {
          noteId: archiveNoteId,
          questionId: q.id,
          wording: q.wording,
          status: q.status,
        };
        await saveLink(link);
      }
    }

    // Save cancellation record
    const cancellation: Cancellation = {
      id: uid('cancel'),
      lessonId,
      cancelledAt: ts,
      sessionDate: lesson.date,
      sessionTime: lesson.time,
      reason: reason || undefined,
      archiveNoteId,
    };
    await saveCancellation(cancellation);

    // Update lesson status
    const updated: Lesson = { ...lesson, status: 'cancelled', updatedAt: ts };
    await saveLesson(updated);

    router.push(`/lessons/${lessonId}`);
  }

  if (loading) return <div className="page-content"><p>Loading…</p></div>;
  if (!lesson) return (
    <div className="page-content">
      <Link href="/records" className="back-link">← Back to Lesson Records</Link>
      <p style={{ color: '#cf222e' }}>Lesson not found.</p>
    </div>
  );

  return (
    <div className="page-content">
      <Link href={`/lessons/${lessonId}`} className="back-link">← Back to Lesson Record</Link>
      <h1 className="page-title">Record Cancellation</h1>

      <div className="card">
        <p style={{ fontWeight: 600 }}>{formatDisplayDate(lesson.date)} · {formatDisplayTime(lesson.time)}</p>
        <p style={{ color: '#57606a', fontSize: 13 }}>{lesson.coach} · {lesson.location}</p>
      </div>

      <div className="form-group">
        <label htmlFor="reason">Reason (optional)</label>
        <select id="reason" value={reason} onChange={e => setReason(e.target.value)}>
          <option value="">No specific reason</option>
          <option value="Scheduling conflict">Scheduling conflict</option>
        </select>
      </div>

      <button className="btn-danger" onClick={handleSave} disabled={saving}>
        {saving ? 'Saving…' : 'Save cancellation'}
      </button>
      <Link href={`/lessons/${lessonId}`} className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
        Keep lesson
      </Link>
    </div>
  );
}
