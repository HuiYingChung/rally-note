import { effectiveLessonStatus, isPast } from './clock';
import type { Lesson, WorkingState } from './types';

export interface CaptureDraft extends WorkingState {
  dirty: boolean;
  selectedDay?: string;
  transcriptionFixture?: boolean;
}

export function captureOrigin(input: string | null, lessonId: string, date?: string | null) {
  const calendar = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? '/calendar?date=' + date : '/calendar';
  if (input === 'calendar' || input === 'Calendar') return calendar;
  if (input === 'notes' || input === 'Notes') return '/notes';
  if (input && !input.includes('\\') && /^\/(calendar|notes|records|lessons\/[\w-]+)(?:\?[^#]*)?$/.test(input)) return input;
  return lessonId && /^[\w-]+$/.test(lessonId) ? '/lessons/' + lessonId : '/notes';
}

export function newCaptureDraft(id: string, lessonId: string, origin: string): CaptureDraft {
  return { id, step: 'capture', chosenLessonId: lessonId, entryContext: origin, originalText: '',
    acceptedTranscript: '', editedPracticeTopics: '', editedCoachReminders: '', dirty: false };
}

export function captureOriginal(draft: WorkingState): string {
  return [draft.originalText, draft.acceptedTranscript].filter(text => text?.trim()).join('\n\n');
}

export function canCapture(lesson: Lesson | undefined): lesson is Lesson {
  return !!lesson && effectiveLessonStatus(lesson) === 'completed' && isPast(lesson.date, lesson.time, lesson.timezone);
}

export function captureErrors(draft: WorkingState, lesson: Lesson | undefined): string[] {
  const errors: string[] = [];
  if (!canCapture(lesson)) errors.push('Choose a lesson date and time.');
  // Legacy transcript step: preserved for old notes that contain an accepted voice transcript.
  if (draft.step === 'transcript' && !draft.acceptedTranscript?.trim()) errors.push('Enter a transcript before saving.');
  else if (!captureOriginal(draft).trim()) errors.push(draft.step === 'summary' ? 'Add lesson notes before saving.' : 'Enter lesson notes before saving.');
  return errors;
}

export function readSummary(data: unknown) {
  if (!data || typeof data !== 'object') throw new Error('Invalid summary');
  const result = data as Record<string, unknown>;
  const lines = (part: unknown) => {
    if (!Array.isArray(part) || !part.every(line => typeof line === 'string')) throw new Error('Invalid summary');
    return part.join('\n');
  };
  return { editedPracticeTopics: lines(result.practiceTopics), editedCoachReminders: lines(result.coachReminders) };
}
