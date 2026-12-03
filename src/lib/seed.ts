import { getDB } from './db';
import { journalResetKey } from './clear-all-data';
import { TIMEZONE, toLocalDate } from './clock';
import { inferredNoteTopicIds, reviewedTeachingCards } from './knowledge';
import type { Lesson, LessonNote, CoachQuestion, NoteQuestionLink } from './types';

function referenceData(now: number) {
  // --- Lessons ---
  // Keep the original IDs so saved notes, coach questions and links still resolve.
  const lessons: (Omit<Lesson, 'date'> & { dayOffset: number })[] = [
    {
      id: 'lesson-oct30-2026',
      dayOffset: -19,
      time: '10:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov06-2026',
      dayOffset: -12,
      time: '10:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov13-2026',
      dayOffset: -5,
      time: '10:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov17a-2026',
      dayOffset: -1,
      time: '10:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 1',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov17b-2026',
      dayOffset: -1,
      time: '18:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 2',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'lesson-nov20-2026',
      dayOffset: 2,
      time: '10:00',
      timezone: TIMEZONE,
      coach: 'Coach Morgan',
      location: 'North Court 2',
      planNotes: 'Doubles defence focus',
      status: 'scheduled',
      createdAt: now,
      updatedAt: now,
    },
  ];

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

  return { lessons, notes, questions, links };
}

const marker = 'phase1-seed-v2';
const cancellationMarker = 'legacy-cancellation-assignments-v1';
const libraryMarker = 'phase3-reviewed-teaching-cards-v2';

function startSeedTransaction(db: Awaited<ReturnType<typeof getDB>>) {
  return db.transaction(['appMeta', 'lessons', 'lessonNotes', 'coachQuestions', 'noteQuestionLinks', 'cancellations', 'teachingCards'], 'readwrite');
}

type SeedTransaction = ReturnType<typeof startSeedTransaction>;

async function installReferenceData(tx: SeedTransaction) {
  const now = Date.now();
  const data = referenceData(now);
  const lessons = tx.objectStore('lessons');
  const notes = tx.objectStore('lessonNotes');
  const questions = tx.objectStore('coachQuestions');
  const links = tx.objectStore('noteQuestionLinks');
  const existingLessons = await lessons.getAll();
  const existingNotes = await notes.getAll();
  const existingQuestions = await questions.getAll();
  // V1 may have lost its localStorage flag. User-deleted notes must stay deleted.
  const hasSeedLesson = existingLessons.some(l => data.lessons.some(f => f.id === l.id));
  const established = hasSeedLesson ||
    existingNotes.some(n => data.notes.some(f => f.id === n.id)) ||
    existingQuestions.some(q => data.questions.some(f => f.id === q.id));
  // A partial V1 journal can still reference a missing original lesson. Restore its historical date.
  const anchorDate = established ? '2026-11-18' : toLocalDate(new Date(now));
  for (const { dayOffset, ...lesson } of data.lessons) {
    if (existingLessons.some(l => l.id === lesson.id)) continue;
    // Shift the date on the calendar, including across daylight-saving changes.
    const day = new Date(anchorDate + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() + dayOffset);
    await lessons.add({ ...lesson, date: day.toISOString().slice(0, 10) });
  }
  if (!established) {
    for (const note of data.notes) if (!await notes.get(note.id)) await notes.add(note);
    for (const q of data.questions) if (!await questions.get(q.id)) await questions.add(q);
    for (const link of data.links) if (!await links.get([link.noteId, link.questionId])) await links.add(link);
  }
  for (const note of existingNotes) {
    if (note.kind === 'regular' && !note.topicIds?.length) {
      const topicIds = inferredNoteTopicIds(note);
      if (topicIds.length) await notes.put({ ...note, topicIds });
    }
  }
}

// V1 kept the target on every assigned question and snapshotted only open questions.
async function repairCancellationAssignments(tx: SeedTransaction) {
  const notes = tx.objectStore('lessonNotes');
  const history = tx.objectStore('cancellations');
  const links = tx.objectStore('noteQuestionLinks');
  const questions = tx.objectStore('coachQuestions');
  const [lessons, allNotes, events, allQuestions] = await Promise.all([
    tx.objectStore('lessons').getAll(), notes.getAll(), history.getAll(), questions.getAll(),
  ]);
  const lessonById = new Map(lessons.map(lesson => [lesson.id, lesson]));
  const noteById = new Map(allNotes.map(note => [note.id, note]));
  const targets = new Set(allQuestions.map(q => q.targetLessonId));
  const eventCounts = new Map<string, number>();
  for (const event of events) eventCounts.set(event.lessonId, (eventCounts.get(event.lessonId) ?? 0) + 1);

  // A target is included only once a single cancellation and its lesson agree.
  // An undefined archive means its old note was explicitly removed.
  const releases = new Map<string, string | undefined>();
  for (const event of events) {
    let archive = event.archiveNoteId ? noteById.get(event.archiveNoteId) : undefined;
    if (event.archiveNoteId && !archive) {
      const { archiveNoteId, ...retained } = event;
      await history.put(retained);
    }
    const lesson = lessonById.get(event.lessonId);
    if (!lesson || lesson.status !== 'cancelled' || eventCounts.get(lesson.id) !== 1 ||
        event.sessionDate !== lesson.date || event.sessionTime !== lesson.time || !targets.has(lesson.id)) continue;

    if (!event.archiveNoteId) {
      const candidates = allNotes.filter(n => n.kind === 'cancelled' && n.lessonId === lesson.id);
      if (candidates.length > 1) continue;
      archive = candidates[0];
      if (!archive) {
        archive = {
          id: 'cancelled-note-' + crypto.randomUUID(), lessonId: lesson.id, kind: 'cancelled',
          originalText: '', practiceTopics: '', coachReminders: '', topicIds: [],
          createdAt: event.cancelledAt, updatedAt: event.cancelledAt,
        };
        await notes.add(archive);
      }
      await history.put({ ...event, archiveNoteId: archive.id });
    }
    if (archive && (archive.kind !== 'cancelled' || archive.lessonId !== lesson.id)) continue;
    releases.set(lesson.id, archive?.id);
  }

  for (const question of allQuestions) {
    const released = question.targetLessonId !== undefined && releases.has(question.targetLessonId);
    const staleSource = question.sourceNoteId !== undefined && !noteById.has(question.sourceNoteId);
    if (!released && !staleSource) continue;
    const updated = { ...question };
    if (staleSource) delete updated.sourceNoteId;
    if (released) {
      const archiveId = releases.get(question.targetLessonId!);
      if (archiveId && !await links.get([archiveId, question.id])) {
        await links.add({ noteId: archiveId, questionId: question.id, wording: question.wording, status: question.status });
      }
      delete updated.targetLessonId;
    }
    await questions.put(updated);
  }
}

export async function seedIfNeeded(): Promise<string | undefined> {
  const tx = startSeedTransaction(await getDB());
  const meta = tx.objectStore('appMeta');
  try {
    const reset = await meta.get(journalResetKey);
    if (!await meta.get(marker)) {
      if (!reset) await installReferenceData(tx);
      await meta.put({ id: marker });
    }
    if (!await meta.get(libraryMarker)) {
      // Existing journals already have the Phase 1 marker. Refresh only the built-in cards.
      const cards = tx.objectStore('teachingCards');
      for (const card of reviewedTeachingCards) await cards.put(card);
      await meta.put({ id: libraryMarker });
    }
    if (!await meta.get(cancellationMarker)) {
      await repairCancellationAssignments(tx);
      await meta.put({ id: cancellationMarker });
    }
    await tx.done;
    return reset?.revision;
  } catch (error) {
    try { tx.abort(); } catch { /* already closed */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
