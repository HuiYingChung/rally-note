import type { LessonNote, NoteQuestionLink } from './types';

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

function normalizeSpelling(text: string): string {
  return text.replaceAll('defence', 'defense')
    .replace(/practis(?=e|ing)/g, 'practic')
    .replace(/\bfoot[\s\p{Pd}]+work\b/gu, 'footwork');
}

/** Built from one note and its explicitly saved links, without lesson or account metadata. */
export function noteKeywordText(note: LessonNote, links: readonly NoteQuestionLink[] = []): string {
  const fields = [note.originalText, note.acceptedTranscript, note.practiceTopics, note.coachReminders,
    ...(note.aiSuggestions || []), ...links.flatMap(link => [link.wording, link.answer])];
  return fields.flatMap(field => {
    if (!field) return [];
    const literal = normalize(field);
    const alternate = normalizeSpelling(literal);
    return alternate === literal ? [literal] : [literal, alternate];
  }).join('\n');
}

export function noteKeywordFilter(query: string) {
  const literal = normalize(query).trim();
  const words = literal.match(/[\p{L}\p{M}\p{N}]+/gu);
  // A punctuation-only query such as "?" still finds that mark in the note.
  if (!words) return (text: string) => text.includes(literal);
  const terms = [...new Set(words.map(normalizeSpelling))];
  return (text: string) => terms.every(term => text.includes(term));
}
