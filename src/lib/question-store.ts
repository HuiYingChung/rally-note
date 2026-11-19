import { getDB } from './db';
import { lessonStartMs, nowMs } from './clock';
import type { CoachQuestion, Lesson, QuestionStatus } from './types';

interface SavedQuestion extends CoachQuestion {
  statusRevision?: string;
  visibilityRevision?: string;
}

export interface QuestionDraft {
  id: string;
  wording: string;
  sourceNoteId?: string;
  targetLessonId?: string;
}

export type QuestionUndo = {
  questionId: string;
  revision: string;
  message: string;
} & (
  | { field: 'status'; previous: QuestionStatus }
  | { field: 'visibility'; previous: boolean }
);

function notifyQuestionChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('rally-note-questions'));
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel('rally-note-questions');
      channel.postMessage('changed');
      channel.close();
    } catch { /* Other tabs also refresh on focus. */ }
  }
}

function canTarget(lesson: Lesson | undefined, at: number) {
  return !!lesson && lesson.status === 'scheduled' && lessonStartMs(lesson) > at;
}

export async function saveCoachQuestion(input: QuestionDraft, at = nowMs()): Promise<CoachQuestion> {
  const wording = input.wording.trim();
  if (!wording) throw new Error('Enter a question for your coach.');
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'noteQuestionLinks', 'lessonNotes', 'lessons'], 'readwrite');
  const questions = tx.objectStore('coachQuestions');
  const priorSave = await questions.get(input.id);
  if (priorSave) { await tx.done; return priorSave; }
  if (input.sourceNoteId && !await tx.objectStore('lessonNotes').get(input.sourceNoteId)) {
    await tx.done;
    throw new Error('This source note was deleted. Return to Questions to save a personal question.');
  }
  if (input.targetLessonId && !canTarget(await tx.objectStore('lessons').get(input.targetLessonId), at)) {
    await tx.done;
    throw new Error('That lesson is no longer upcoming. Choose another lesson or leave the question unassigned.');
  }
  const duplicate = input.sourceNoteId && (await questions.getAll()).find(q =>
    q.sourceNoteId === input.sourceNoteId && q.targetLessonId === input.targetLessonId && q.wording === wording);
  const question: SavedQuestion = duplicate ? { ...duplicate } : {
    id: input.id, wording, status: 'open', listVisible: true,
    sourceNoteId: input.sourceNoteId, targetLessonId: input.targetLessonId, createdAt: at, updatedAt: at,
  };
  if (!question.listVisible) {
    question.listVisible = true;
    question.visibilityRevision = crypto.randomUUID();
    question.updatedAt = at;
  }
  await questions.put(question);
  if (input.sourceNoteId) {
    await tx.objectStore('noteQuestionLinks').put({
      noteId: input.sourceNoteId, questionId: question.id, wording: question.wording, status: question.status,
    });
  }
  await tx.done;
  notifyQuestionChange();
  return question;
}

export async function listQuestionsForNote(sourceNoteId?: string) {
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'noteQuestionLinks', 'lessonNotes', 'lessons']);
  const [questions, links, notes, lessons] = await Promise.all([
    tx.objectStore('coachQuestions').getAll(),
    sourceNoteId ? tx.objectStore('noteQuestionLinks').index('by-note').getAll(sourceNoteId) : [],
    tx.objectStore('lessonNotes').getAll(), tx.objectStore('lessons').getAll(),
  ]);
  await tx.done;
  const scopedIds = new Set(links.map(link => link.questionId));
  const byNote = new Map(notes.map(n => [n.id, n.lessonId]));
  const byLesson = new Map(lessons.map(l => [l.id, l]));
  return questions.filter(q => q.listVisible && (!sourceNoteId || scopedIds.has(q.id) || q.sourceNoteId === sourceNoteId))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .map(q => ({ ...q, sourceLesson: byLesson.get(byNote.get(q.sourceNoteId || '') || '') }));
}

export async function changeQuestion(id: string, action: QuestionStatus | 'remove', at = nowMs()): Promise<QuestionUndo | null> {
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'noteQuestionLinks'], 'readwrite');
  const questions = tx.objectStore('coachQuestions');
  const q: SavedQuestion | undefined = await questions.get(id);
  if (!q || !q.listVisible || q.status === action) { await tx.done; return null; }
  const linkStore = tx.objectStore('noteQuestionLinks');
  const links = await linkStore.index('by-question').getAll(id);
  const revision = crypto.randomUUID();
  let undo: QuestionUndo;
  if (action === 'remove') {
    undo = { questionId: id, field: 'visibility', previous: true, revision,
      message: links.length ? `Removed from list. Kept as ${q.status} in lesson notes.` : 'Removed from list.' };
    q.listVisible = false;
    q.visibilityRevision = revision;
  } else {
    undo = { questionId: id, field: 'status', previous: q.status, revision, message: `Moved to ${action}.` };
    q.status = action;
    q.statusRevision = revision;
    for (const link of links) await linkStore.put({ ...link, status: action });
  }
  await questions.put({ ...q, updatedAt: at });
  await tx.done;
  notifyQuestionChange();
  return undo;
}

export async function undoQuestionChange(undo: QuestionUndo, at = nowMs()): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'noteQuestionLinks'], 'readwrite');
  const questions = tx.objectStore('coachQuestions');
  const q: SavedQuestion | undefined = await questions.get(undo.questionId);
  const revisionField = undo.field === 'status' ? 'statusRevision' : 'visibilityRevision';
  if (!q || q[revisionField] !== undo.revision) { await tx.done; return false; }
  if (undo.field === 'status') {
    q.status = undo.previous;
    const store = tx.objectStore('noteQuestionLinks');
    for (const link of await store.index('by-question').getAll(q.id)) await store.put({ ...link, status: q.status });
  } else {
    q.listVisible = undo.previous;
  }
  q[revisionField] = crypto.randomUUID();
  await questions.put({ ...q, updatedAt: at });
  await tx.done;
  notifyQuestionChange();
  return true;
}

export async function assignPendingQuestion(questionId: string, lessonId: string, at = nowMs()) {
  const db = await getDB();
  const tx = db.transaction(['coachQuestions', 'lessons'], 'readwrite');
  const questions = tx.objectStore('coachQuestions');
  const [q, lesson] = await Promise.all([questions.get(questionId), tx.objectStore('lessons').get(lessonId)]);
  if (!q || q.status !== 'open' || !q.listVisible || q.targetLessonId || !canTarget(lesson, at)) {
    await tx.done;
    throw new Error('This question or lesson is no longer available for assignment.');
  }
  await questions.put({ ...q, targetLessonId: lessonId, updatedAt: at });
  await tx.done;
  notifyQuestionChange();
}
