'use client';
import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { saveQuestion, saveLink } from '@/lib/db';
import type { CoachQuestion, NoteQuestionLink } from '@/lib/types';
import { now } from '@/lib/clock';

const PERSONAL_SUGGESTION = 'When should I start my split step as my opponent hits?';

function uid() {
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function NewQuestionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sourceNoteId = searchParams.get('sourceNoteId') ?? '';
  const [wording, setWording] = useState('');
  const [showSuggestion, setShowSuggestion] = useState(!sourceNoteId);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Tab' && showSuggestion && !wording.trim()) {
      e.preventDefault();
      setWording(PERSONAL_SUGGESTION);
      setShowSuggestion(false);
    }
  }

  async function handleSave() {
    if (!wording.trim()) {
      setError('Enter a question for your coach.');
      return;
    }
    if (saving) return;
    setSaving(true);
    const ts = now().getTime();
    const q: CoachQuestion = {
      id: uid(),
      wording: wording.trim(),
      status: 'open',
      listVisible: true,
      sourceNoteId: sourceNoteId || undefined,
      createdAt: ts,
      updatedAt: ts,
    };
    await saveQuestion(q);
    if (sourceNoteId) {
      const link: NoteQuestionLink = {
        noteId: sourceNoteId,
        questionId: q.id,
        wording: q.wording,
        status: 'open',
      };
      await saveLink(link);
    }
    router.push('/questions');
  }

  return (
    <div className="page-content">
      <Link href="/questions" className="back-link">← Back to Questions</Link>
      <h1 className="page-title">Add a Question</h1>

      {sourceNoteId && (
        <p style={{ fontSize: 13, color: '#57606a', marginBottom: 12 }}>
          This question will be linked to your note. <Link href={`/notes/${sourceNoteId}`} className="btn-link">View note</Link>
        </p>
      )}

      <div className="form-group" style={{ position: 'relative' }}>
        <label htmlFor="wording">Question for my coach</label>
        <textarea
          id="wording"
          value={wording}
          onChange={e => { setWording(e.target.value); setShowSuggestion(false); }}
          onKeyDown={handleKeyDown}
          rows={4}
          aria-describedby={showSuggestion && !wording.trim() ? 'suggestion-hint' : undefined}
        />
        {showSuggestion && !wording.trim() && (
          <p id="suggestion-hint" style={{ fontSize: 12, color: '#57606a', marginTop: 4 }}>
            Suggestion (press Tab to accept): <em>{PERSONAL_SUGGESTION}</em>
          </p>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>

      <button className="btn-primary" onClick={handleSave} disabled={saving}>
        {saving ? 'Saving…' : 'Save question'}
      </button>
      <Link href="/questions" className="btn-secondary" style={{ display: 'block', textDecoration: 'none', textAlign: 'center' }}>
        Cancel
      </Link>
    </div>
  );
}

export default function NewQuestionPage() {
  return (
    <Suspense fallback={<div className="page-content"><p>Loading…</p></div>}>
      <NewQuestionContent />
    </Suspense>
  );
}
