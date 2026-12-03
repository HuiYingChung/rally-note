import { getDB } from './db';
import { journalWrite } from './journal-session';
import { isExplicitNoteTie } from './question-store';
import type { Lesson, WorkingState } from './types';

function detachDraft(draft: WorkingState, lesson: Lesson, removedNotes: Set<string>): WorkingState | undefined {
  const updated = { ...draft };
  const path = draft.entryContext?.split(/[?#]/)[0];
  const lessonPath = '/lessons/' + encodeURIComponent(lesson.id);
  const deletedOrigin = path === lessonPath || path?.startsWith(lessonPath + '/') ||
    [...removedNotes].some(id => path === '/notes/' + encodeURIComponent(id));
  if (deletedOrigin) updated.entryContext = '/notes';
  if (draft.chosenLessonId === lesson.id) {
    delete updated.chosenLessonId;
    updated.selectedDay = lesson.date;
    updated.tieToLesson = !!draft.newLesson;
  }
  if (draft.chatsByLesson?.[lesson.id]) {
    const parked = { ...draft.chatsByLesson };
    delete parked[lesson.id];
    updated.chatsByLesson = parked;
  }
  return deletedOrigin || draft.chosenLessonId === lesson.id || draft.chatsByLesson?.[lesson.id] ? updated : undefined;
}

export async function deleteLesson(lessonId: string): Promise<void> {
  if (!lessonId) throw new Error('Choose a lesson to delete.');
  const db = await getDB();
  const tx = await journalWrite(db, ['lessons', 'lessonNotes', 'cancellations', 'coachQuestions', 'noteQuestionLinks', 'workingState']);
  const lessons = tx.objectStore('lessons');
  const notes = tx.objectStore('lessonNotes');
  const events = tx.objectStore('cancellations');
  const questions = tx.objectStore('coachQuestions');
  const links = tx.objectStore('noteQuestionLinks');
  const working = tx.objectStore('workingState');
  try {
    const lesson = await lessons.get(lessonId);
    if (!lesson) { await tx.done; return; }
    const [attached, cancellations, allQuestions, drafts] = await Promise.all([
      notes.index('by-lesson').getAll(lessonId), events.getAll(), questions.getAll(), working.getAll(),
    ]);
    const archives = attached.filter(note => note.kind === 'cancelled');
    const archiveIds = new Set(archives.map(note => note.id));
    const archiveLinks = (await Promise.all(archives.map(note => links.index('by-note').getAll(note.id)))).flat();
    const explicitlyTied = new Set(archiveLinks.filter(isExplicitNoteTie).map(link => link.noteId));
    const removedNotes = new Set<string>();
    const archiveDates = new Map(cancellations.filter(event => event.lessonId === lessonId && event.archiveNoteId)
      .map(event => [event.archiveNoteId, event.sessionDate]));
    const writes: Promise<unknown>[] = [lessons.delete(lessonId)];
    for (const note of attached) {
      const written = [note.originalText, note.acceptedTranscript, note.practiceTopics, note.coachReminders, ...(note.aiSuggestions || [])];
      if (note.kind === 'cancelled' && !explicitlyTied.has(note.id) && !written.some(text => text?.trim())) {
        removedNotes.add(note.id);
        writes.push(notes.delete(note.id));
      } else {
        writes.push(notes.put({ ...note, lessonId: '', date: archiveDates.get(note.id) || lesson.date, kind: 'regular' }));
      }
    }
    const sourceNotes = new Map(allQuestions.map(question => [question.id, question.sourceNoteId]));
    for (const link of archiveLinks) {
      if (removedNotes.has(link.noteId) || (!isExplicitNoteTie(link) && sourceNotes.get(link.questionId) !== link.noteId)) {
        writes.push(links.delete([link.noteId, link.questionId]));
      }
    }
    for (const event of cancellations) {
      if (event.lessonId === lessonId) writes.push(events.delete(event.id));
      else if (event.archiveNoteId && archiveIds.has(event.archiveNoteId)) {
        delete event.archiveNoteId;
        writes.push(events.put(event));
      }
    }
    for (const question of allQuestions) {
      const lostSource = !!question.sourceNoteId && removedNotes.has(question.sourceNoteId);
      if (!lostSource && question.targetLessonId !== lessonId) continue;
      if (lostSource) delete question.sourceNoteId;
      if (question.targetLessonId === lessonId) delete question.targetLessonId;
      writes.push(questions.put(question));
    }
    for (const draft of drafts) {
      const updated = detachDraft(draft, lesson, removedNotes);
      if (updated) writes.push(working.put(updated));
    }
    await Promise.all([...writes, tx.done]);
  } catch (error) {
    try { tx.abort(); } catch { /* The failed request may already have aborted the transaction. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
