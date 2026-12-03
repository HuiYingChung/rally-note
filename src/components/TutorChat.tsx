'use client';
import { useEffect, useRef, useState } from 'react';
import { MAX_REFLECTION_ROUNDS, REFLECTION_GREETING, mergeLearnerContributions } from '@/lib/reflection-text';
import { extractReportedContent, readSummary } from '@/lib/noteCapture';
import { MAX_REFLECTION_MESSAGE_CHARS } from '@/lib/captureLimits';
import { AI_CLIENT_WAIT_MS, aiRequestHeaders } from '@/lib/ai-timing';
import type { ChatMessage, WorkingState } from '@/lib/types';

type ChatDraft = Pick<WorkingState, 'chatHistory' | 'chatRoundCount' | 'chatComposer'>;
type Operation = 'reply' | 'draft' | 'chat-note';

export interface TutorChatProps {
  existingText: string;
  history: ChatMessage[];
  roundCount: number;
  composer: string;
  onChange: (patch: Partial<ChatDraft>, dirty?: boolean) => void;
  runChatFinish: (task: () => Promise<void>, signal: AbortSignal) => Promise<void>;
  onFinish: (draftText: string, history: ChatMessage[], roundCount: number, review: ReturnType<typeof readSummary>) => void;
  onCancel: () => void;
  disabled?: boolean;
  reducedMotion?: boolean;
}

const greeting: ChatMessage = { role: 'tutor', content: REFLECTION_GREETING };

export default function TutorChat({
  existingText, history, roundCount, composer, onChange, runChatFinish, onFinish, onCancel,
  disabled = false, reducedMotion = false,
}: TutorChatProps) {
  const startedWithComposer = useRef(!!composer);
  const [pending, setPending] = useState<Operation | null>(null);
  const [error, setError] = useState<{ message: string; replyFailed: boolean } | null>(null);
  const [editedTurn, setEditedTurn] = useState<string>();
  const request = useRef<{ controller: AbortController; operation: Operation } | null>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const showOpeningDots = !history.length && !reducedMotion && !startedWithComposer.current;
  const hasShare = history.some(message => message.role === 'learner');
  const lastWasLearner = history.at(-1)?.role === 'learner';
  const atLimit = roundCount >= MAX_REFLECTION_ROUNDS;
  const busyDraft = pending === 'draft' || pending === 'chat-note';
  const excess = composer.trim().length - MAX_REFLECTION_MESSAGE_CHARS;
  const invalidTurn = history.findIndex(turn => turn.role === 'learner' && turn.content.length > MAX_REFLECTION_MESSAGE_CHARS);
  const repairText = editedTurn ?? history[invalidTurn]?.content ?? '';
  const canFinish = hasShare && !busyDraft && !disabled;
  const replyFailed = error?.replyFailed ?? false;

  // Keep the greeting first even when the learner sends before the animation ends.
  const messages = history[0]?.content === REFLECTION_GREETING && history[0].role === 'tutor'
    ? history : [greeting, ...history];

  useEffect(() => {
    if (history.length) return;
    const greet = () => { if (!request.current) onChange({ chatHistory: [greeting] }, false); };
    if (!showOpeningDots) { greet(); return; }
    const timer = window.setTimeout(greet, 800);
    return () => window.clearTimeout(timer);
  }, [history.length, showOpeningDots, onChange]);

  useEffect(() => () => {
    request.current?.controller.abort();
    request.current = null;
  }, []);

  useEffect(() => {
    conversation.current?.lastElementChild?.scrollIntoView({
      block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth',
    });
  }, [history, pending, showOpeningDots, reducedMotion]);

  async function submit(operation: Operation, turns: ChatMessage[]) {
    // Finish can supersede a pending reply. Discard that request's eventual result.
    if (request.current && request.current.operation !== 'reply') return;
    request.current?.controller.abort();
    const controller = new AbortController();
    request.current = { controller, operation };
    setPending(operation);
    if (!replyFailed) setError(null);
    const startedAt = Date.now();
    const timer = window.setTimeout(() => controller.abort(), AI_CLIENT_WAIT_MS);
    const drafting = operation !== 'reply';
    async function applyResult() {
      if (controller.signal.aborted) return;
      if (operation === 'chat-note') {
        const text = mergeLearnerContributions(existingText, turns.filter(turn => turn.role === 'learner').map(turn => turn.content));
        const tutorReplies = turns.filter(turn => turn.role === 'tutor' && turn.content !== REFLECTION_GREETING).map(turn => turn.content);
        onFinish(text, turns, roundCount, readSummary({ ...extractReportedContent(text), aiSuggestions: tutorReplies }));
        return;
      }
      const response = await fetch(drafting ? '/api/notes/chat-draft' : '/api/notes/reflect', {
        method: 'POST',
        headers: aiRequestHeaders(startedAt),
        signal: controller.signal,
        body: JSON.stringify(drafting ? { history: turns, existingText, review: true } : { history: turns, roundCount }),
      });
      const result = await response.json().catch(() => null);
      if (request.current?.controller !== controller) return;
      if (controller.signal.aborted) throw new Error('Request timed out.');
      if (!response.ok) throw new Error(result?.error?.message || 'The service is unavailable.');
      const text = drafting ? result?.draft : result?.reply;
      if (typeof text !== 'string' || !text.trim()) throw new Error('The service returned an empty response.');
      if (drafting) {
        onFinish(text, turns, roundCount, readSummary(result?.review));
      } else {
        // A reply only updates the conversation; the learner can keep typing in the meantime.
        onChange({ chatHistory: [...turns, { role: 'tutor', content: text }], chatRoundCount: roundCount + 1 });
        setError(null);
      }
    }
    try {
      if (drafting) await runChatFinish(applyResult, controller.signal);
      else await applyResult();
    } catch (cause) {
      if (request.current?.controller !== controller) return;
      const message = controller.signal.aborted
        ? (drafting ? 'Note creation timed out.' : 'Your tutor did not reply in time.')
        : (cause instanceof Error ? cause.message : 'The service is unavailable.');
      setError({ message, replyFailed: operation === 'reply' || replyFailed });
    } finally {
      window.clearTimeout(timer);
      if (request.current?.controller === controller) {
        request.current = null;
        setPending(null);
      }
    }
  }

  function send() {
    const content = composer.trim();
    if (!content || excess > 0 || invalidTurn >= 0 || disabled || request.current || lastWasLearner) return;
    const turns: ChatMessage[] = [...messages, { role: 'learner', content }];
    // Save the turn and clear the composer together, before contacting the service.
    onChange({ chatHistory: turns, chatRoundCount: roundCount, chatComposer: '' });
    setError(null);
    if (!atLimit) void submit('reply', turns);
  }

  function turnsForNote(): ChatMessage[] {
    const content = composer.trim();
    return content ? [...messages, { role: 'learner', content }] : messages;
  }

  function finish() {
    if (canFinish && excess <= 0 && invalidTurn < 0) void submit('draft', turnsForNote());
  }

  function cancel() {
    request.current?.controller.abort();
    request.current = null;
    onCancel();
  }

  const showTyping = showOpeningDots || pending === 'reply';
  const canRetry = lastWasLearner && !atLimit && !pending && !disabled && invalidTurn < 0;

  return (
    <section className="tutor-chat" aria-label="Chat with your AI tutor">
      <div ref={conversation} className="tutor-conversation" role="log" aria-live="polite" aria-atomic="false" aria-label="Tutor conversation">
        {!showOpeningDots && messages.map((msg, i) => (
          <div key={i} className={msg.role === 'tutor' ? 'tutor-bubble' : 'learner-bubble'}>
            <strong>{msg.role === 'tutor' ? 'AI tutor' : 'You'}</strong><br /><span className="chat-message-text">{msg.content}</span>
          </div>
        ))}
        {showTyping && (
          <div className={reducedMotion ? 'tutor-bubble' : 'tutor-bubble tutor-typing'}
            role="status" aria-label="AI tutor is typing">
            {reducedMotion ? 'AI tutor is typing…' :
              <span aria-hidden="true" className="tutor-dots"><span /><span /><span /></span>}
          </div>
        )}
      </div>

      {error && !pending && <p className="field-error" role="alert">{error.message} {replyFailed ? 'Select Try again to request the reply.' : 'Select Review draft to try again.'} Your messages are still here.</p>}

      {invalidTurn >= 0 && <div className="form-group">
        <label htmlFor="tutor-repair">Edit a saved message</label>
        <p id="tutor-repair-limit">This earlier message exceeds 2,000 characters. Shorten it to continue the conversation.</p>
        <textarea id="tutor-repair" rows={4} aria-describedby="tutor-repair-limit" value={repairText}
          onChange={event => setEditedTurn(event.target.value)} />
        <button type="button" className="btn-secondary" disabled={disabled || !repairText.trim() || repairText.trim().length > MAX_REFLECTION_MESSAGE_CHARS}
          onClick={() => {
            onChange({ chatHistory: history.map((turn, index) => index === invalidTurn ? { ...turn, content: repairText.trim() } : turn) });
            setEditedTurn(undefined);
          }}>Save edited message</button>
      </div>}

      {!hasShare && existingText.trim() && (
        <div style={{ fontSize: '.9375rem' }}>
          <p style={{ margin: '0 0 .3rem' }}>Your existing note:</p>
          <p style={{ margin: '0 0 .5rem', fontStyle: 'italic', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {existingText.trim().slice(0, 300)}{existingText.trim().length > 300 ? '…' : ''}
          </p>
          <button type="button" className="btn-link" onClick={() => onChange({ chatComposer: existingText.trim() })}
            disabled={disabled || busyDraft || !!composer.trim()}>
            Use this as my opening share
          </button>
        </div>
      )}

      {!replyFailed && <div className="form-group" style={{ margin: 0 }}>
        <label htmlFor="tutor-composer" className="sr-only">Your message</label>
        <textarea id="tutor-composer" rows={3} value={composer} disabled={disabled || busyDraft}
          onChange={e => onChange({ chatComposer: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={atLimit ? 'Type your final answer…' : 'Type your answer… (Enter to send)'}
          aria-label="Your message to the AI tutor" aria-invalid={excess > 0 || undefined}
          aria-describedby={excess > 0 ? 'tutor-length-error' : undefined} />
        {excess > 0 && <p id="tutor-length-error" role="status" className="field-error">Shorten this message by {excess.toLocaleString('en-US')} {excess === 1 ? 'character' : 'characters'} to meet the 2,000-character limit.</p>}
      </div>}

      <div style={{ display: 'grid', gap: '.5rem' }}>
        {!replyFailed && <button type="button" className="btn-secondary" onClick={send}
          disabled={disabled || !!pending || !composer.trim() || excess > 0 || invalidTurn >= 0 || lastWasLearner}>
          Send
        </button>}
        {(replyFailed || canRetry) && <button type="button" className={replyFailed ? 'btn-primary' : 'btn-secondary'} disabled={!canRetry}
          onClick={() => { if (!request.current) void submit('reply', messages); }}>
          {replyFailed ? 'Try again' : 'Get tutor reply'}
        </button>}
        {hasShare && !replyFailed && <button type="button" className="btn-primary" onClick={finish} disabled={!canFinish || excess > 0 || invalidTurn >= 0}>
          {busyDraft ? 'Preparing draft…' : 'Review draft'}
        </button>}
        {error && hasShare && <>
          <button type="button" className="btn-secondary" disabled={!canFinish || !!pending}
            aria-describedby="chat-note-hint" onClick={() => void submit('chat-note', turnsForNote())}>
            Use this chat as a note
          </button>
          <p id="chat-note-hint">Review your words and choose which AI tutor replies to include before saving.</p>
        </>}
        {!replyFailed && <button type="button" className="btn-secondary" onClick={cancel} disabled={disabled}>Cancel chat</button>}
      </div>
    </section>
  );
}
