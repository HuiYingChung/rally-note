'use client';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getAllQuestions, updateQuestionStatus, setQuestionVisibility } from '@/lib/db';
import type { CoachQuestion, QuestionStatus } from '@/lib/types';

interface UndoBanner {
  message: string;
  questionId: string;
  prevStatus: QuestionStatus;
  prevVisible: boolean;
}

function QuestionsContent() {
  const searchParams = useSearchParams();
  const sourceNoteFilter = searchParams.get('sourceNoteId') ?? '';
  const [questions, setQuestions] = useState<CoachQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [undo, setUndo] = useState<UndoBanner | null>(null);

  async function reload() {
    const qs = await getAllQuestions();
    setQuestions(qs.sort((a, b) => a.createdAt - b.createdAt));
  }

  useEffect(() => { reload().then(() => setLoading(false)); }, []);

  const visible = questions.filter(q => q.listVisible && (!sourceNoteFilter || q.sourceNoteId === sourceNoteFilter));
  const open = visible.filter(q => q.status === 'open');
  const resolved = visible.filter(q => q.status === 'resolved');

  async function toggleStatus(q: CoachQuestion) {
    const prev = q.status;
    const next: QuestionStatus = q.status === 'open' ? 'resolved' : 'open';
    await updateQuestionStatus(q.id, next);
    await reload();
    setUndo({
      message: `Moved to ${next}.`,
      questionId: q.id,
      prevStatus: prev,
      prevVisible: q.listVisible,
    });
  }

  async function removeFromList(q: CoachQuestion) {
    const hasSource = !!q.sourceNoteId;
    await setQuestionVisibility(q.id, false);
    await reload();
    const msg = hasSource
      ? `Removed from list. Kept as ${q.status} in lesson notes.`
      : 'Removed from list.';
    setUndo({
      message: msg,
      questionId: q.id,
      prevStatus: q.status,
      prevVisible: true,
    });
  }

  async function handleUndo() {
    if (!undo) return;
    await updateQuestionStatus(undo.questionId, undo.prevStatus);
    await setQuestionVisibility(undo.questionId, undo.prevVisible);
    await reload();
    setUndo(null);
  }

  function QuestionRow({ q }: { q: CoachQuestion }) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <p style={{ fontSize: 15 }}>{q.wording}</p>
        {q.sourceNoteId && (
          <p style={{ fontSize: 12, color: '#57606a' }}>
            Source: <Link href={`/notes/${q.sourceNoteId}`} className="btn-link">View note</Link>
          </p>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn-secondary"
            style={{ width: 'auto', padding: '4px 10px', fontSize: 13 }}
            onClick={() => toggleStatus(q)}
          >
            {q.status === 'open' ? 'Mark resolved' : 'Reopen'}
          </button>
          <button
            className="btn-secondary"
            style={{ width: 'auto', padding: '4px 10px', fontSize: 13 }}
            onClick={() => removeFromList(q)}
          >
            Remove from list
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-content">
      <h1 className="page-title">Questions for My Coach</h1>

      {sourceNoteFilter && (
        <div style={{ marginBottom: 12 }}>
          <p style={{ fontSize: 13, color: '#57606a' }}>Showing questions from one note.</p>
          <Link href="/questions" className="btn-link">Show all</Link>
        </div>
      )}

      <Link href="/questions/new" className="btn-primary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center', marginBottom: 16 }}>
        Add a question
      </Link>

      {undo && (
        <div className="undo-banner">
          <span>{undo.message}</span>
          <button
            onClick={handleUndo}
            style={{ background: 'none', border: 'none', color: '#3b82d4', cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
          >
            Undo
          </button>
        </div>
      )}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <p className="section-title">Open ({open.length})</p>
          {open.length === 0 ? (
            <p style={{ color: '#57606a', fontSize: 14 }}>No open questions.</p>
          ) : (
            open.map(q => <QuestionRow key={q.id} q={q} />)
          )}

          <p className="section-title" style={{ marginTop: 20 }}>Resolved ({resolved.length})</p>
          {resolved.length === 0 ? (
            <p style={{ color: '#57606a', fontSize: 14 }}>No resolved questions.</p>
          ) : (
            resolved.map(q => <QuestionRow key={q.id} q={q} />)
          )}
        </>
      )}
    </div>
  );
}

export default function QuestionsPage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <QuestionsContent />
    </Suspense>
  );
}
