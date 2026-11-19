import { getDB } from './db';
import { canCapture, captureOriginal, type CaptureDraft } from './noteCapture';
import { nowMs } from './clock';
import { topicIdsForText } from './knowledge';
import type { LessonNote } from './types';

export class CaptureLessonChanged extends Error {}

export async function commitCapturedNote(draft: CaptureDraft, withSummary: boolean): Promise<string> {
  const originalText = captureOriginal(draft);
  if (!originalText.trim() || (draft.step === 'transcript' && !draft.acceptedTranscript?.trim())) throw new Error('Enter lesson notes or record your voice.');
  const db = await getDB();
  const tx = db.transaction(['lessons', 'lessonNotes', 'workingState'], 'readwrite');
  const lesson = draft.chosenLessonId ? await tx.objectStore('lessons').get(draft.chosenLessonId) : undefined;
  if (!canCapture(lesson)) {
    await tx.done;
    throw new CaptureLessonChanged('Choose a lesson date and time.');
  }
  const id = 'note-' + draft.id.replace(/^capture-/, '');
  const previous = await tx.objectStore('lessonNotes').get(id);
  const practiceTopics = withSummary ? draft.editedPracticeTopics : '';
  const updatedAt = nowMs();
  const note: LessonNote = { id, lessonId: lesson.id, kind: 'regular', originalText,
    acceptedTranscript: draft.acceptedTranscript?.trim() ? draft.acceptedTranscript : undefined,
    practiceTopics, coachReminders: withSummary ? draft.editedCoachReminders : '',
    topicIds: topicIdsForText([originalText, practiceTopics].filter(Boolean).join('\n')),
    createdAt: previous?.createdAt ?? updatedAt, updatedAt };
  await tx.objectStore('lessonNotes').put(note);
  await tx.objectStore('workingState').delete(draft.id);
  await tx.done;
  return id;
}
