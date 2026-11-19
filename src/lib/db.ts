import { openDB, DBSchema, IDBPDatabase } from 'idb';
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
const DB_VERSION = 1;

interface RallyNoteDB extends DBSchema {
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
      upgrade(db) {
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
      },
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

export async function deleteNote(noteId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['lessonNotes', 'noteQuestionLinks'], 'readwrite');
  await tx.objectStore('lessonNotes').delete(noteId);
  const links = await tx.objectStore('noteQuestionLinks').index('by-note').getAll(noteId);
  for (const link of links) {
    await tx.objectStore('noteQuestionLinks').delete([link.noteId, link.questionId]);
  }
  await tx.done;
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

export async function saveWorkingState(ws: WorkingState): Promise<void> {
  const db = await getDB();
  await db.put('workingState', ws);
}

export async function deleteWorkingState(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('workingState', id);
}
