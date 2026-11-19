import {
  saveLesson,
  saveNote,
  saveQuestion,
  saveLink,
  saveCard,
  getAllLessons,
} from './db';
import type { Lesson, LessonNote, CoachQuestion, NoteQuestionLink, TeachingCard } from './types';

const SEED_KEY = 'rally-note-seeded-v1';

export async function seedIfNeeded(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (localStorage.getItem(SEED_KEY)) return;

  const existing = await getAllLessons();
  if (existing.length > 0) {
    localStorage.setItem(SEED_KEY, '1');
    return;
  }

  await runSeed();
  localStorage.setItem(SEED_KEY, '1');
}

async function runSeed(): Promise<void> {
  const tz = 'America/Chicago';
  const now = Date.now();

  // --- Lessons ---
  const lessons: Lesson[] = [
    {
      id: 'lesson-oct30-2026',
      date: '2026-10-30',
      time: '10:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov06-2026',
      date: '2026-11-06',
      time: '10:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov13-2026',
      date: '2026-11-13',
      time: '10:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov17a-2026',
      date: '2026-11-17',
      time: '10:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov17b-2026',
      date: '2026-11-17',
      time: '18:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 2',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov20-2026',
      date: '2026-11-20',
      time: '10:00',
      timezone: tz,
      coach: 'Coach Morgan',
      location: 'North Court 2',
      planNotes: 'Doubles defence focus',
      status: 'scheduled',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const l of lessons) await saveLesson(l);

  // --- Notes ---
  const notes: LessonNote[] = [
    {
      id: 'note-oct30-shortserve',
      lessonId: 'lesson-oct30-2026',
      kind: 'regular',
      originalText: 'Practiced short serve, keeping the shuttle low over the net.',
      practiceTopics: 'Short serve',
      coachReminders: 'Keep the shuttle as low as possible over the net.',
      topicIds: ['topic-shortserve'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'note-nov06-doubles',
      lessonId: 'lesson-nov06-2026',
      kind: 'regular',
      originalText: 'Doubles defence. I kept drifting behind my partner instead of playing side by side.',
      practiceTopics: 'Doubles defence',
      coachReminders: '',
      topicIds: ['topic-doublesdefence'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'note-nov13-lift',
      lessonId: 'lesson-nov13-2026',
      kind: 'regular',
      originalText: 'I lifted from the net and stayed up front. My coach asked me to move back beside my partner.',
      practiceTopics: 'Switching to defence after a lift',
      coachReminders: 'After the lift, move back beside your partner.',
      topicIds: ['topic-doublesdefence'],
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const n of notes) await saveNote(n);

  // --- Questions ---
  const questions: CoachQuestion[] = [
    {
      id: 'q-shortserve-height',
      wording: 'How low should my short serve cross the net?',
      status: 'resolved',
      listVisible: true,
      sourceNoteId: 'note-oct30-shortserve',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'q-doubles-space',
      wording: 'How much space should I leave between my partner and me in defence?',
      status: 'open',
      listVisible: true,
      sourceNoteId: 'note-nov06-doubles',
      targetLessonId: 'lesson-nov20-2026',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const q of questions) await saveQuestion(q);

  // --- Links ---
  const links: NoteQuestionLink[] = [
    {
      noteId: 'note-oct30-shortserve',
      questionId: 'q-shortserve-height',
      wording: 'How low should my short serve cross the net?',
      status: 'resolved',
    },
    {
      noteId: 'note-nov06-doubles',
      questionId: 'q-doubles-space',
      wording: 'How much space should I leave between my partner and me in defence?',
      status: 'open',
    },
  ];
  for (const l of links) await saveLink(l);

  // --- Teaching Cards ---
  const cards: TeachingCard[] = [
    {
      id: 'topic-doublesdefence',
      title: 'Doubles defensive formation',
      aliases: ['doubles defence', 'doubles defense', 'defensive formation', 'side by side'],
      passage:
        'In doubles, when defending, both players should adopt a side-by-side formation. ' +
        'This means standing level with your partner across the width of the court, ' +
        'rather than one in front of the other. The side-by-side position allows each player to cover their half of the court effectively.',
      sourceAuthor: 'UGA PEDB Program',
      sourceTitle: 'Strategies, Ch.1 – Badminton, Doubles',
      sourceUrl: 'https://open.online.uga.edu/badminton/chapter/strategies/',
      sourceSection: 'Doubles strategy',
      license: 'CC BY 4.0',
      attribution: 'UGA PEDB Program, "Strategies," Ch.1 – Badminton, Doubles. Licensed under CC BY 4.0.',
      adaptationNote: 'Passage adapted for conciseness.',
      furtherReadingUrl:
        'https://www.badminton.org.au/wp-content/uploads/2022/11/2.-BWF-ST-Lesson-Plans_Inclusivity_ENGLISH.pdf#page=106',
      contentVersion: '1.0',
      reviewDate: '2026-11-01',
    },
    {
      id: 'topic-shortserve',
      title: 'Short serve technique',
      aliases: ['short serve', 'low serve', 'serve height'],
      passage:
        'The short serve in badminton aims to clear the net by as small a margin as possible, ' +
        'making it harder for the opponent to attack. The shuttle should travel flat and low.',
      sourceAuthor: 'RallyNote knowledge base',
      sourceTitle: 'Short serve basics',
      sourceUrl: '',
      sourceSection: 'Serve technique',
      license: 'CC BY 4.0',
      attribution: 'RallyNote knowledge base.',
      contentVersion: '1.0',
      reviewDate: '2026-11-01',
    },
  ];
  for (const c of cards) await saveCard(c);
}
