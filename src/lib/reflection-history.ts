import { ApiInputError } from './api-input';
import { MAX_REFLECTION_MESSAGE_CHARS } from './captureLimits';
import { MAX_REFLECTION_ROUNDS, REFLECTION_GREETING } from './reflection-text';
import type { ChatMessage } from './types';

/** Early Finish and recovery can leave adjacent learner messages in a valid history. */
export function readReflectionHistory(value: unknown, maxMessages: number) {
  if (!Array.isArray(value) || value.length > maxMessages) throw new ApiInputError('Invalid reflection history.');
  const history: ChatMessage[] = [];
  let followUps = 0;
  for (const msg of value) {
    if (!msg || typeof msg !== 'object') throw new ApiInputError('Invalid reflection message.');
    const { role, content } = msg;
    if (role !== 'tutor' && role !== 'learner') throw new ApiInputError('Invalid reflection role.');
    if (typeof content !== 'string' || !content.trim()) throw new ApiInputError('Enter a reflection message.');
    if (content.length > MAX_REFLECTION_MESSAGE_CHARS) throw new ApiInputError('A reflection message exceeds 2,000 characters.', 413);
    const text = content.trim();
    if (role === 'tutor' && !(history.length === 0 && text === REFLECTION_GREETING)) {
      if (history.at(-1)?.role !== 'learner') throw new ApiInputError('A follow-up must follow a learner message.');
      followUps++;
    }
    history.push({ role, content: text });
  }
  if (followUps > MAX_REFLECTION_ROUNDS) throw new ApiInputError('Too many tutor follow-ups.');
  return { history, followUps };
}
