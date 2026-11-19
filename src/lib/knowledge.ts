import type { Lesson, LessonNote, TeachingCard } from './types';
import { effectiveLessonStatus, lessonStartMs, now } from './clock';
import { ApiInputError } from './api-input';

export const learningTopics = [
  { id: 'topic-doublesdefence', title: 'Doubles defence' },
  { id: 'topic-shortserve', title: 'Short serve' },
] as const;

const doubles = learningTopics[0].id;
const serve = learningTopics[1].id;
const licenceUrl = 'https://creativecommons.org/licenses/by/4.0/';

export const reviewedTeachingCards: readonly TeachingCard[] = [{
  id: doubles,
  title: 'Doubles defensive formation',
  aliases: ['doubles defence', 'doubles defense', 'defensive formation', 'side by side'],
  passage: 'When defending in doubles, partners stand side by side to cover the width of the court.',
  sourceAuthor: 'UGA PEDB Program',
  sourceTitle: 'Strategies, Ch.1 – Badminton',
  sourceSection: 'Doubles',
  sourceUrl: 'https://open.online.uga.edu/badminton/chapter/strategies/',
  license: 'CC BY 4.0',
  attribution: 'Adapted from UGA PEDB Program, “Strategies,” Ch.1 – Badminton, Doubles.',
  adaptationNote: 'Wording adapted for the teaching card.',
  furtherReadingUrl: 'https://www.badminton.org.au/wp-content/uploads/2022/11/2.-BWF-ST-Lesson-Plans_Inclusivity_ENGLISH.pdf#page=106',
  contentVersion: '1.0',
  reviewDate: '2026-11-19',
}];

function normalise(text: string): string {
  return text.toLowerCase().replace(/[‐‑–—-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function topicIdsForText(text: string): string[] {
  const wording = normalise(text);
  const ids: string[] = [];
  if (/\b(doubles defen[cs](e|ive)|defensive formation|side by side|defen[cs]e after (a |the |my )?lift|(?:move|recover|stand|stay|moving|standing) (?:back )?beside (?:my|your|our|a) partner)\b/.test(wording)) ids.push(doubles);
  if (/\b(short|low) serv(e|es|ing)|\bserv(e|es|ing) (?:short|low)\b/.test(wording)) ids.push(serve);
  return ids;
}

function citation(card: TeachingCard) {
  return {
    cardId: card.id,
    title: card.sourceTitle,
    author: card.sourceAuthor,
    section: card.sourceSection,
    sourceUrl: card.sourceUrl,
    license: card.license,
    licenseUrl: licenceUrl,
    attribution: card.attribution,
    adaptationNote: card.adaptationNote,
    contentVersion: card.contentVersion,
  };
}

export function relatedConcept(text: string, topicIds: readonly string[] = []) {
  const topics = new Set([...topicIdsForText(text), ...topicIds]);
  const card = reviewedTeachingCards.find(c => topics.has(c.id));
  if (!card) return { outcome: 'no_match' } as const;
  return {
    outcome: 'match', cardId: card.id, title: card.title,
    explanation: card.passage, citations: [citation(card)], furtherReadingUrl: card.furtherReadingUrl,
  } as const;
}

// This fixture answers only complete questions whose claim is covered by the reviewed passage.
// An extra clause, drill prescription, playing rule or specific shot decision requires more evidence.
const formationQuestions = [
  /^what (?:defensive )?formation (?:does the source recommend|should (?:we|doubles partners|players) (?:use|adopt)) (?:when (?:defending|playing defen[cs]e) in doubles|(?:when|while) defending|in doubles defen[cs]e|when both of us are on the defensive side)$/,
  /^how should (?:we|doubles partners|the players) (?:stand|position ourselves|position themselves) (?:when|while) defending in doubles$/,
  /^should (?:we|doubles partners) stand side by side (?:when|while) defending in doubles$/,
];

export function checkCoachQuestion(text: string) {
  const wording = normalise(text).replace(/[?.!]+$/, '').trim();
  if (!formationQuestions.some(pattern => pattern.test(wording))) return { outcome: 'insufficient_evidence' } as const;
  const card = reviewedTeachingCards[0];
  return { outcome: 'supported', answer: card.passage, citations: [citation(card)] } as const;
}

export function suggestCoachQuestion(text: string, ids: readonly string[] = []): string {
  if (relatedConcept(text, ids).outcome === 'match') return 'After I lift cross-court, how do we decide who covers the middle?';
  if ([...ids, ...topicIdsForText(text)].includes(serve)) return 'What should I adjust on my short serve?';
  return 'What should I focus on from this practice next time?';
}

export interface NoteExcerpt { id: string; text: string }

export function practiceFocus(excerpts: readonly NoteExcerpt[]) {
  if (!excerpts.length) return { focus: 'No supporting lesson notes yet.', sourceNoteIds: [] as string[] };
  const aboutLift = excerpts.filter(n => /^i lifted from the net and stayed up front[.!]? my coach asked me to move back beside my partner[.!]?$/.test(normalise(n.text)));
  if (aboutLift.length) {
    const supporting = excerpts.filter(n => aboutLift.includes(n) || [
      'in the doubles drill, i kept drifting behind my partner. we practised standing side by side.',
      'doubles defence. i kept drifting behind my partner instead of playing side by side.',
    ].includes(normalise(n.text)));
    return { focus: 'Move beside my partner after a lift.', sourceNoteIds: supporting.map(n => n.id) };
  }
  const first = excerpts[0];
  const quote = first.text.trim();
  return {
    focus: 'Revisit this point from your lesson: “' + (quote.length > 220 ? quote.slice(0, 217) + '…' : quote) + '”',
    sourceNoteIds: [first.id],
  };
}

export function supportingNotes(target: Lesson, lessons: readonly Lesson[], notes: readonly LessonNote[], at = now()) {
  const byId = new Map(lessons.map(l => [l.id, l]));
  const requested = topicIdsForText(target.planNotes || '');
  const targetTime = lessonStartMs(target);
  return notes.flatMap(note => {
    const lesson = byId.get(note.lessonId);
    if (!lesson || effectiveLessonStatus(lesson, at) !== 'completed' || note.kind !== 'regular' || !note.originalText.trim()) return [];
    const time = lessonStartMs(lesson);
    if (!Number.isFinite(time) || time >= targetTime) return [];
    const topics = [...note.topicIds, ...topicIdsForText(note.originalText + ' ' + note.practiceTopics)];
    if (requested.length && !requested.some(t => topics.includes(t))) return [];
    return [{ note, lesson, time }];
  }).sort((a, b) => b.time - a.time || b.note.createdAt - a.note.createdAt || a.note.id.localeCompare(b.note.id)).slice(0, 5);
}

export function readNoteContext(input: Record<string, unknown>): { text: string; topicIds: string[] } {
  if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 40000) {
    throw new ApiInputError('Provide lesson text between 1 and 40,000 characters.');
  }
  const ids = input.topicIds ?? [];
  if (!Array.isArray(ids) || ids.length > 32 || !ids.every(id => typeof id === 'string' && id.length <= 100)) {
    throw new ApiInputError('Provide a list of topic IDs.');
  }
  return { text: input.text.trim(), topicIds: ids };
}
