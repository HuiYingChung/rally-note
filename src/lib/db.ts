import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { effectiveLessonStatus, now } from './clock';
import { captureNoteId } from './noteCapture';
import type {
  Lesson,
  LessonNote,
  CoachQuestion,
  NoteQuestionLink,
  Cancellation,
  TeachingCard,
  WorkingState,
} from './types';

const DB_NAME = 'rally-note';
const DB_VERSION = 2;

interface RallyNoteDB extends DBSchema {
  appMeta: { key: string; value: { id: string; revision?: string; favorites?: string[] } };
  lessons: {
    key: string;
    value: Lesson;
    indexes: { 'by-date': string };
  };
  lessonNotes: {
    key: string;
    value: LessonNote;
    indexes: { 'by-lesson': string; 'by-topic': string };
  };
  coachQuestions: {
    key: string;
    value: CoachQuestion;
    indexes: { 'by-status': string };
  };
  noteQuestionLinks: {
    key: [string, string]; // [noteId, questionId]
    value: NoteQuestionLink;
    indexes: { 'by-note': string; 'by-question': string };
  };
  cancellations: {
    key: string;
    value: Cancellation;
    indexes: { 'by-lesson': string };
  };
  teachingCards: {
    key: string;
    value: TeachingCard;
  };
  workingState: {
    key: string;
    value: WorkingState;
  };
}

let dbPromise: Promise<IDBPDatabase<RallyNoteDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<RallyNoteDB>> {
  if (!dbPromise) {
    dbPromise = openDB<RallyNoteDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          // lessons
          const lessonStore = db.createObjectStore('lessons', { keyPath: 'id' });
          lessonStore.createIndex('by-date', 'date');

          // lessonNotes
          const noteStore = db.createObjectStore('lessonNotes', { keyPath: 'id' });
          noteStore.createIndex('by-lesson', 'lessonId');
          noteStore.createIndex('by-topic', 'topicIds', { multiEntry: true });

          // coachQuestions
          const qStore = db.createObjectStore('coachQuestions', { keyPath: 'id' });
          qStore.createIndex('by-status', 'status');

          // noteQuestionLinks
          const linkStore = db.createObjectStore('noteQuestionLinks', { keyPath: ['noteId', 'questionId'] });
          linkStore.createIndex('by-note', 'noteId');
          linkStore.createIndex('by-question', 'questionId');

          // cancellations
          const cancelStore = db.createObjectStore('cancellations', { keyPath: 'id' });
          cancelStore.createIndex('by-lesson', 'lessonId');

          // teachingCards
          db.createObjectStore('teachingCards', { keyPath: 'id' });

          // workingState
          db.createObjectStore('workingState', { keyPath: 'id' });
        }
        if (oldVersion < 2) db.createObjectStore('appMeta', { keyPath: 'id' });
      },
      blocked() {
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('rallynote-storage-blocked'));
      },
      blocking(_currentVersion, _requestedVersion, event) {
        (event.target as IDBDatabase).close();
        dbPromise = null;
      },
      terminated() { dbPromise = null; },
    }).catch(error => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

// --- Lesson helpers ---
export async function getAllLessons(): Promise<Lesson[]> {
  const db = await getDB();
  return db.getAll('lessons');
}

export async function getLesson(id: string): Promise<Lesson | undefined> {
  const db = await getDB();
  return db.get('lessons', id);
}

export async function saveLesson(lesson: Lesson): Promise<void> {
  const db = await getDB();
  await db.put('lessons', lesson);
}

// --- LessonNote helpers ---
export async function getAllNotes(): Promise<LessonNote[]> {
  const db = await getDB();
  return db.getAll('lessonNotes');
}

export async function getNote(id: string): Promise<LessonNote | undefined> {
  const db = await getDB();
  return db.get('lessonNotes', id);
}

export async function getNotesByLesson(lessonId: string): Promise<LessonNote[]> {
  const db = await getDB();
  return db.getAllFromIndex('lessonNotes', 'by-lesson', lessonId);
}

export async function saveNote(note: LessonNote): Promise<void> {
  const db = await getDB();
  await db.put('lessonNotes', note);
}

export async function updateNote(note: LessonNote): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('lessonNotes', 'readwrite');
  const current = await tx.store.get(note.id);
  if (!current) throw new Error('This note was deleted.');
  // Editing note text may race with deletion of its lesson in another tab.
  await Promise.all([tx.store.put({ ...note, lessonId: current.lessonId, kind: current.kind, date: current.date }), tx.done]);
}

export async function deleteNote(noteId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['lessonNotes', 'noteQuestionLinks', 'coachQuestions', 'cancellations'], 'readwrite');
  const links = tx.objectStore('noteQuestionLinks');
  const questions = tx.objectStore('coachQuestions');
  const events = tx.objectStore('cancellations');
  const [noteLinks, allQuestions, cancellations] = await Promise.all([
    links.index('by-note').getAll(noteId),
    questions.getAll(),
    events.getAll(),
  ]);
  const writes: Promise<unknown>[] = [tx.objectStore('lessonNotes').delete(noteId)];
  for (const link of noteLinks) writes.push(links.delete([noteId, link.questionId]));
  for (const question of allQuestions) {
    if (question.sourceNoteId !== noteId) continue;
    delete question.sourceNoteId;
    writes.push(questions.put(question));
  }
  for (const cancellation of cancellations) {
    if (cancellation.archiveNoteId !== noteId) continue;
    delete cancellation.archiveNoteId;
    writes.push(events.put(cancellation));
  }
  await Promise.all([...writes, tx.done]);
}

// --- CoachQuestion helpers ---
export async function getAllQuestions(): Promise<CoachQuestion[]> {
  const db = await getDB();
  return db.getAll('coachQuestions');
}

export async function getQuestion(id: string): Promise<CoachQuestion | undefined> {
  const db = await getDB();
  return db.get('coachQuestions', id);
}

export async function saveQuestion(q: CoachQuestion): Promise<void> {
  const db = await getDB();
  await db.put('coachQuestions', q);
}

// Update question status and sync all linked note snapshots
export async function updateQuestionStatus(
  questionId: string,
  status: CoachQuestion['status']
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'noteQuestionLinks'], 'readwrite');
  const q = await tx.objectStore('coachQuestions').get(questionId);
  if (q) {
    q.status = status;
    q.updatedAt = Date.now();
    await tx.objectStore('coachQuestions').put(q);
  }
  const links = await tx.objectStore('noteQuestionLinks').index('by-question').getAll(questionId);
  for (const link of links) {
    link.status = status;
    await tx.objectStore('noteQuestionLinks').put(link);
  }
  await tx.done;
}

export async function setQuestionVisibility(questionId: string, visible: boolean): Promise<void> {
  const db = await getDB();
  const q = await db.get('coachQuestions', questionId);
  if (q) {
    q.listVisible = visible;
    q.updatedAt = Date.now();
    await db.put('coachQuestions', q);
  }
}

// --- NoteQuestionLink helpers ---
export async function getLinksByNote(noteId: string): Promise<NoteQuestionLink[]> {
  const db = await getDB();
  return db.getAllFromIndex('noteQuestionLinks', 'by-note', noteId);
}

export async function getLinksByQuestion(questionId: string): Promise<NoteQuestionLink[]> {
  const db = await getDB();
  return db.getAllFromIndex('noteQuestionLinks', 'by-question', questionId);
}

export async function saveLink(link: NoteQuestionLink): Promise<void> {
  const db = await getDB();
  await db.put('noteQuestionLinks', link);
}

// --- Cancellation helpers ---
export async function cancelLesson(
  lessonId: string,
  reason = '',
  at = now(),
): Promise<Cancellation> {
  const db = await getDB();
  const tx = db.transaction(['lessons', 'cancellations', 'lessonNotes', 'coachQuestions', 'noteQuestionLinks'], 'readwrite');
  const lessons = tx.objectStore('lessons');
  const events = tx.objectStore('cancellations');
  const notes = tx.objectStore('lessonNotes');
  const questions = tx.objectStore('coachQuestions');
  const links = tx.objectStore('noteQuestionLinks');
  const [lesson, previous, allQuestions, lessonNotes] = await Promise.all([
    lessons.get(lessonId),
    events.index('by-lesson').getAll(lessonId),
    questions.getAll(),
    notes.index('by-lesson').getAll(lessonId),
  ]);
  if (!lesson) throw new Error('Lesson not found.');

  const event = previous.sort((a, b) => a.cancelledAt - b.cancelledAt)[0];
  if (!event && effectiveLessonStatus(lesson, at) !== 'scheduled') {
    throw new Error('Only a scheduled lesson can be cancelled.');
  }
  const assigned = allQuestions.filter(question => question.targetLessonId === lessonId);
  const stamp = event?.cancelledAt ?? at.getTime();
  // An older interrupted save may already have created the archive or event.
  // A dangling archive ID, by contrast, represents a note that was deleted.
  const archive = event?.archiveNoteId
    ? lessonNotes.find(note => note.id === event.archiveNoteId && note.kind === 'cancelled')
    : lessonNotes.find(note => note.kind === 'cancelled');
  const createArchive = assigned.length > 0 && !archive && !event?.archiveNoteId;
  const archiveNoteId = archive?.id ?? (createArchive ? 'cancelled-note-' + lessonId : undefined);
  const cancellation: Cancellation = event ? { ...event, archiveNoteId } : {
    id: 'cancellation-' + lessonId,
    lessonId,
    sessionDate: lesson.date,
    sessionTime: lesson.time,
    cancelledAt: stamp,
    reason: reason.trim() || undefined,
    archiveNoteId,
  };
  const writes: Promise<unknown>[] = [];
  if (createArchive && archiveNoteId) {
    writes.push(notes.add({
      id: archiveNoteId, lessonId, kind: 'cancelled', originalText: '',
      practiceTopics: '', coachReminders: '', topicIds: [], createdAt: stamp, updatedAt: stamp,
    }));
  }
  for (const question of assigned) {
    if (archiveNoteId) {
      writes.push(links.put({
        noteId: archiveNoteId, questionId: question.id, wording: question.wording, status: question.status,
      }));
    }
    const released = { ...question, updatedAt: at.getTime() };
    delete released.targetLessonId;
    writes.push(questions.put(released));
  }
  if (!event || event.archiveNoteId !== archiveNoteId) writes.push(events.put(cancellation));
  if (lesson.status !== 'cancelled') writes.push(lessons.put({ ...lesson, status: 'cancelled', updatedAt: stamp }));
  await Promise.all([...writes, tx.done]);
  return cancellation;
}

export async function getAllCancellations(): Promise<Cancellation[]> {
  const db = await getDB();
  return db.getAll('cancellations');
}

export async function getCancellationsByLesson(lessonId: string): Promise<Cancellation[]> {
  const db = await getDB();
  return db.getAllFromIndex('cancellations', 'by-lesson', lessonId);
}

export async function saveCancellation(c: Cancellation): Promise<void> {
  const db = await getDB();
  await db.put('cancellations', c);
}

// --- TeachingCard helpers ---
export async function getAllCards(): Promise<TeachingCard[]> {
  const db = await getDB();
  return db.getAll('teachingCards');
}

export async function getCard(id: string): Promise<TeachingCard | undefined> {
  const db = await getDB();
  return db.get('teachingCards', id);
}

export async function saveCard(card: TeachingCard): Promise<void> {
  const db = await getDB();
  await db.put('teachingCards', card);
}

// --- WorkingState helpers ---
export async function getWorkingState(id: string): Promise<WorkingState | undefined> {
  const db = await getDB();
  return db.get('workingState', id);
}

// An unfinished copy in another tab must not replace a generated draft or revive a saved note.
export async function saveWorkingState(ws: WorkingState): Promise<WorkingState | 'saved' | undefined> {
  const db = await getDB();
  const tx = db.transaction(['workingState', 'lessonNotes'], 'readwrite');
  const store = tx.objectStore('workingState');
  const [saved, previous] = await Promise.all([
    tx.objectStore('lessonNotes').getKey(captureNoteId(ws.id)), store.get(ws.id),
  ]);
  if (saved !== undefined || (previous?.chatFinished && !ws.chatFinished)) {
    await tx.done;
    return saved !== undefined ? 'saved' : previous;
  }
  await store.put(ws);
  await tx.done;
}

export async function deleteWorkingState(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('workingState', id);
}
