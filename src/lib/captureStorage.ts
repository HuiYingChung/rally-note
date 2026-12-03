import { getDB } from './db';
import { journalWrite } from './journal-session';
import { canCapture, captureErrors, captureNoteId, captureOriginal, LESSON_SELECTION_MESSAGE, type CaptureDraft } from './noteCapture';
import { nowMs, TIMEZONE } from './clock';
import { inferredNoteTopicIds } from './knowledge';
import type { LessonNote } from './types';

export class CaptureLessonChanged extends Error {}
export class CaptureDraftChanged extends Error {}

export async function commitCapturedNote(draft: CaptureDraft, withSummary: boolean): Promise<string> {
  const id = captureNoteId(draft.id);
  const db = await getDB();
  const tx = await journalWrite(db, ['lessons', 'lessonNotes', 'workingState']);
  const previous = await tx.objectStore('lessonNotes').get(id);
  if (previous) {
    await tx.done;
    return id;
  }
  if (!draft.chatFinished && (await tx.objectStore('workingState').get(draft.id))?.chatFinished) {
    await tx.done;
    throw new CaptureDraftChanged('This chat was finished in another tab. Reload to review the note before saving.');
  }
  const lessons = tx.objectStore('lessons');
  const linked = draft.chosenLessonId ? await lessons.get(draft.chosenLessonId) : undefined;
  if (draft.chosenLessonId && !canCapture(linked)) throw new CaptureLessonChanged(LESSON_SELECTION_MESSAGE);
  const errors = captureErrors(draft, linked);
  if (errors.length) throw new Error(errors.join(' '));
  const date = linked?.date || draft.selectedDay!;
  const updatedAt = nowMs();
  const added = draft.newLesson;
  const lessonId = linked?.id || (added ? 'lesson-' + draft.id : '');
  const originalText = captureOriginal(draft);
  const practiceTopics = withSummary ? draft.editedPracticeTopics : '';
  const coachReminders = withSummary ? draft.editedCoachReminders : '';
  const aiSuggestions = withSummary ? draft.aiSuggestions?.filter(line => draft.includedSuggestions?.includes(line)) : [];
  const note: LessonNote = { id, lessonId, date, kind: 'regular', originalText,
    acceptedTranscript: draft.acceptedTranscript?.trim() ? draft.acceptedTranscript : undefined,
    practiceTopics, coachReminders, aiSuggestions,
    topicIds: inferredNoteTopicIds({ originalText, practiceTopics, coachReminders, aiSuggestions }),
    createdAt: updatedAt, updatedAt };
  try {
    if (added && !linked) {
      await lessons.add({ id: lessonId, date, time: added.time, timezone: TIMEZONE,
        coach: added.coach.trim(), location: added.location.trim(), status: 'completed', createdAt: updatedAt, updatedAt });
    }
    await tx.objectStore('lessonNotes').put(note);
    await tx.objectStore('workingState').delete(draft.id);
    await tx.done;
  } catch (error) {
    // Also roll back if a later write throws synchronously after the inline lesson was added.
    try { tx.abort(); } catch { /* The transaction may have already aborted. */ }
    await tx.done.catch(() => {});
    throw error;
  }
  return id;
}
