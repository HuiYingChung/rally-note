import type { ChatMessage } from './types';

export const REFLECTION_GREETING = "Hi! What's one moment from this lesson you'd like to talk through?";
export const MAX_REFLECTION_ROUNDS = 3;

/** Keep the conversation verbatim when the learner takes it straight to the editor. */
export function formatChatAsNote(existingText: string, history: ChatMessage[]): string {
  const turns = history.filter((turn, index) =>
    turn.content.trim() && !(index === 0 && turn.role === 'tutor' && turn.content === REFLECTION_GREETING));
  const note = existingText.trim();
  const opening = turns[0]?.role === 'learner' ? turns[0].content.trim() : '';
  const openingIncludesNote = opening === note || (opening.startsWith(note) &&
    (/\p{P}$/u.test(note) || /^[\s\p{P}]/u.test(opening.slice(note.length))));
  const parts: string[] = [];
  if (note && !openingIncludesNote) parts.push(existingText);

  const hasTutorReply = turns.some(turn => turn.role === 'tutor');
  for (const { role, content } of turns) {
    const speaker = role === 'tutor' ? 'AI tutor' : 'You';
    parts.push(hasTutorReply ? `${speaker}: ${content}` : content);
  }
  return parts.join('\n\n');
}

function sentences(text: string): string[] {
  return text.match(/[^\r\n]+?(?:[。！？]+[」』”"]*|[.!?]+[”"]*(?=\s|$)|(?=[\r\n]|$))/gu)
    ?.map(sentence => sentence.trim()).filter(Boolean) ?? [];
}

/** Check only exact sentences the learner supplied in both the note and the opening share. */
export function repeatsOpeningSentence(draft: string, existingText: string, openingShare: string): boolean {
  const existing = sentences(existingText);
  const opening = sentences(openingShare);
  const generated = sentences(draft);
  for (const sentence of new Set(existing)) {
    if (!opening.includes(sentence)) continue;
    const countIn = (parts: string[]) => parts.filter(part => part === sentence).length;
    if (countIn(generated) > Math.max(countIn(existing), countIn(opening))) return true;
  }
  return false;
}

/** Preserve the learner's wording when the chat repeats or expands their existing note. */
export function mergeLearnerContributions(existingText: string, learnerParts: string[]): string {
  let existing = existingText.trim();
  const shares = learnerParts.map(part => part.trim()).filter(Boolean);
  const opening = shares[0];
  if (existing && opening?.startsWith(existing) &&
      (/[。！？.!?][」』”"]*$/u.test(existing) || /^[\s\p{P}]/u.test(opening.slice(existing.length)))) {
    // The learner used the whole note as the start of their opening share.
    existing = opening;
  }

  const seen = new Set(sentences(existing));
  const additions: string[] = [];
  for (const share of shares) {
    const parts = sentences(share);
    const newParts = parts.filter(sentence => !seen.has(sentence));
    if (newParts.length === parts.length && parts.length) additions.push(share);
    else if (newParts.length) {
      // Remove duplicate sentences in place so the remaining text keeps its original punctuation and spacing.
      let offset = 0;
      let retained = '';
      for (const sentence of parts) {
        const start = share.indexOf(sentence, offset);
        if (!seen.has(sentence)) retained += share.slice(offset, start) + sentence;
        offset = start + sentence.length;
      }
      additions.push(retained.trim());
    }
    parts.forEach(sentence => seen.add(sentence));
  }
  return [existing, additions.join(' ')].filter(Boolean).join('\n\n');
}
