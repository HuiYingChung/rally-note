import { getDB } from './db';
import { journalWrite } from './journal-session';
import { lessonStartMs, nowMs, toLocalDate } from './clock';
import { noteDate } from './noteViews';
import type { CoachQuestion, Lesson, LessonNote, NoteQuestionLink, QuestionStatus } from './types';

interface SavedQuestion extends CoachQuestion {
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
  field: 'visibility';
  previous: true;
};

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

// Older explicit ties always had an answer. Automatic source and cancellation links had neither field.
export function isExplicitNoteTie(link: NoteQuestionLink) {
  return link.tiedToNote === true || !!link.answer;
}

export async function saveCoachQuestion(input: QuestionDraft, at = nowMs()): Promise<CoachQuestion> {
  const wording = input.wording.trim();
  if (!wording) throw new Error('Enter a question for your coach.');
  const db = await getDB();
  const tx = await journalWrite(db, ['coachQuestions', 'noteQuestionLinks', 'lessonNotes', 'lessons']);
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
  const links = tx.objectStore('noteQuestionLinks');
  if (input.sourceNoteId && !await links.get([input.sourceNoteId, question.id])) {
    await links.add({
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
    tx.objectStore('noteQuestionLinks').getAll(),
    tx.objectStore('lessonNotes').getAll(), tx.objectStore('lessons').getAll(),
  ]);
  await tx.done;
  const scopedIds = new Set(links.filter(link => link.noteId === sourceNoteId).map(link => link.questionId));
  const byNote = new Map(notes.map(n => [n.id, n]));
  const byLesson = new Map(lessons.map(l => [l.id, l]));
  const ties = new Map<string, { noteId: string; date: string; time?: string }[]>();
  for (const link of links) {
    const note = byNote.get(link.noteId);
    if (!isExplicitNoteTie(link) || !note) continue;
    const existing = ties.get(link.questionId) || [];
    existing.push({ noteId: note.id, date: noteDate(note, byLesson), time: byLesson.get(note.lessonId)?.time });
    ties.set(link.questionId, existing);
  }
  return questions.filter(q => q.listVisible && (!sourceNoteId || scopedIds.has(q.id) || q.sourceNoteId === sourceNoteId))
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
    .map(q => ({ ...q, askedDate: toLocalDate(new Date(q.createdAt)), ties: ties.get(q.id) || [] }));
}

export async function getSavedAnswerLinks(noteId?: string) {
  const db = await getDB();
  const tx = db.transaction('noteQuestionLinks');
  const rows = noteId ? await tx.store.index('by-note').getAll(noteId) : await tx.store.getAll();
  await tx.done;
  return rows.filter(isExplicitNoteTie);
}

export function answerPreviews(links: NoteQuestionLink[]) {
  const firstQuestion = new Map<string, string>();
  for (const link of links) {
    if (isExplicitNoteTie(link) && !firstQuestion.has(link.noteId)) firstQuestion.set(link.noteId, link.wording);
  }
  return firstQuestion;
}

export function notePreview(note: LessonNote, answers: ReadonlyMap<string, string>, limit: number) {
  const text = note.originalText || note.acceptedTranscript || answers.get(note.id) || '';
  return text.length > limit ? text.slice(0, limit) + '…' : text;
}

export async function getAnswerDestinations() {
  const db = await getDB();
  const tx = db.transaction(['lessons', 'lessonNotes', 'noteQuestionLinks']);
  const [lessons, notes, links] = await Promise.all([
    tx.objectStore('lessons').getAll(), tx.objectStore('lessonNotes').getAll(), tx.objectStore('noteQuestionLinks').getAll(),
  ]);
  await tx.done;
  const previews = answerPreviews(links);
  return {
    lessons: lessons.filter(lesson => lesson.status !== 'cancelled')
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id)),
    notes: notes.filter(note => note.kind === 'regular').sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      .map(note => ({ id: note.id, lessonId: note.lessonId, label: notePreview(note, previews, 100) || 'Lesson note' })),
  };
}

type AnswerDestination = { lessonId: string; noteId?: string };

export async function saveQuestionAnswer(id: string, text: string, destination?: AnswerDestination, at = nowMs()) {
  const submittedAnswer = text.trim();
  if (!submittedAnswer && !destination) throw new Error('Enter the coach’s answer before saving.');
  const db = await getDB();
  const tx = await journalWrite(db, ['coachQuestions', 'lessons', 'lessonNotes', 'noteQuestionLinks']);
  const questions = tx.objectStore('coachQuestions');
  const links = tx.objectStore('noteQuestionLinks');
  const notes = tx.objectStore('lessonNotes');
  const [question, previous] = await Promise.all([questions.get(id), links.index('by-question').getAll(id)]);
  if (!question?.listVisible) throw new Error('This question is no longer in My Questions.');
  const answer = submittedAnswer || question.answer || previous.find(link => link.answer)?.answer;
  const writes: Promise<unknown>[] = [];
  let targetId = destination?.noteId;
  if (destination) {
    const [lesson, existingNotes] = await Promise.all([
      tx.objectStore('lessons').get(destination.lessonId), notes.index('by-lesson').getAll(destination.lessonId),
    ]);
    if (!lesson || lesson.status === 'cancelled') throw new Error('That lesson is no longer available. Choose another lesson.');
    const regular = existingNotes.filter(note => note.kind === 'regular');
    if (targetId) {
      if (!regular.some(note => note.id === targetId)) throw new Error('That note is no longer available. Choose a note again.');
    } else {
      // A repeat submission after creating a note uses the first transaction’s tie.
      targetId = regular.find(note => previous.some(link => link.noteId === note.id && isExplicitNoteTie(link)))?.id;
      if (!targetId && regular.length) throw new Error('This lesson now has notes. Reopen the lesson picker to choose one.');
      if (!targetId) {
        targetId = crypto.randomUUID();
        writes.push(notes.add({ id: targetId, lessonId: lesson.id, kind: 'regular', originalText: '',
          practiceTopics: '', coachReminders: '', topicIds: [], createdAt: at, updatedAt: at }));
      }
    }
  }
  writes.push(questions.put({ ...question, ...(answer && { answer }), updatedAt: at }));
  for (const link of previous) {
    if (answer && isExplicitNoteTie(link) && link.noteId !== targetId && link.answer !== answer) {
      writes.push(links.put({ ...link, answer }));
    }
  }
  if (targetId) writes.push(links.put({ noteId: targetId, questionId: id, wording: question.wording,
    status: question.status, tiedToNote: true, ...(answer && { answer }) }));
  await Promise.all([...writes, tx.done]);
  notifyQuestionChange();
}

export async function changeQuestion(id: string, action: QuestionStatus | 'remove', at = nowMs()): Promise<QuestionUndo | null> {
  const db = await getDB();
  const tx = await journalWrite(db, ['coachQuestions', 'noteQuestionLinks']);
  const questions = tx.objectStore('coachQuestions');
  const q: SavedQuestion | undefined = await questions.get(id);
  if (!q || !q.listVisible || q.status === action) { await tx.done; return null; }
  const linkStore = tx.objectStore('noteQuestionLinks');
  const links = await linkStore.index('by-question').getAll(id);
  let undo: QuestionUndo | null = null;
  if (action === 'remove') {
    const revision = crypto.randomUUID();
    undo = { questionId: id, field: 'visibility', previous: true, revision,
      message: links.some(isExplicitNoteTie) ? 'Removed from list. The question is saved in your notes.' : 'Removed from list.' };
    q.listVisible = false;
    q.visibilityRevision = revision;
  } else {
    q.status = action;
    for (const link of links) await linkStore.put({ ...link, status: action });
  }
  await questions.put({ ...q, updatedAt: at });
  await tx.done;
  notifyQuestionChange();
  return undo;
}

export async function undoQuestionChange(undo: QuestionUndo, at = nowMs()): Promise<boolean> {
  if (undo.field !== 'visibility' || undo.previous !== true || !undo.revision) return false;
  const db = await getDB();
  const tx = await journalWrite(db, ['coachQuestions']);
  const questions = tx.objectStore('coachQuestions');
  const q: SavedQuestion | undefined = await questions.get(undo.questionId);
  if (!q || q.listVisible || q.visibilityRevision !== undo.revision) { await tx.done; return false; }
  q.listVisible = true;
  q.visibilityRevision = crypto.randomUUID();
  await questions.put({ ...q, updatedAt: at });
  await tx.done;
  notifyQuestionChange();
  return true;
}

export async function assignPendingQuestion(questionId: string, lessonId: string, at = nowMs()) {
  const db = await getDB();
  const tx = await journalWrite(db, ['coachQuestions', 'lessons']);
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
