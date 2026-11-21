import { getDB } from './db';
import { canCapture, captureNoteId, captureOriginal, LESSON_SELECTION_MESSAGE, type CaptureDraft } from './noteCapture';
import { nowMs } from './clock';
import { topicIdsForText } from './knowledge';
import type { LessonNote } from './types';

export class CaptureLessonChanged extends Error {}
export class CaptureDraftChanged extends Error {}

export async function commitCapturedNote(draft: CaptureDraft, withSummary: boolean): Promise<string> {
  const originalText = captureOriginal(draft);
  if (!originalText.trim()) throw new Error('Enter lesson notes before saving.');
  const db = await getDB();
  const tx = db.transaction(['lessons', 'lessonNotes', 'workingState'], 'readwrite');
  const lesson = draft.chosenLessonId ? await tx.objectStore('lessons').get(draft.chosenLessonId) : undefined;
  if (!canCapture(lesson)) {
    await tx.done;
    throw new CaptureLessonChanged(LESSON_SELECTION_MESSAGE);
  }
  const id = captureNoteId(draft.id);
  const previous = await tx.objectStore('lessonNotes').get(id);
  if (previous) {
    await tx.done;
    return id;
  }
  if (!draft.chatFinished && (await tx.objectStore('workingState').get(draft.id))?.chatFinished) {
    await tx.done;
    throw new CaptureDraftChanged('This chat was finished in another tab. Reload to review the note before saving.');
  }
  const practiceTopics = withSummary ? draft.editedPracticeTopics : '';
  const updatedAt = nowMs();
  const note: LessonNote = { id, lessonId: lesson.id, kind: 'regular', originalText,
    acceptedTranscript: draft.acceptedTranscript?.trim() ? draft.acceptedTranscript : undefined,
    practiceTopics, coachReminders: withSummary ? draft.editedCoachReminders : '',
    topicIds: topicIdsForText([originalText, practiceTopics].filter(Boolean).join('\n')),
    createdAt: updatedAt, updatedAt };
  await tx.objectStore('lessonNotes').put(note);
  await tx.objectStore('workingState').delete(draft.id);
  await tx.done;
  return id;
}
