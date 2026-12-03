import { effectiveLessonStatus, isPast, todayLocal } from './clock';
import { isCalendarDate } from './noteViews';
import type { Lesson, WorkingState } from './types';

export const LESSON_SELECTION_MESSAGE = 'The selected lesson is unavailable. Choose another lesson or uncheck “Tie to a lesson”.';

export function captureNoteId(draftId: string): string {
  return 'note-' + draftId.replace(/^capture-/, '');
}

export interface CaptureDraft extends WorkingState {
  dirty: boolean;
}

export function captureOrigin(input: string | null, lessonId: string, date?: string | null) {
  const calendar = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? '/calendar?date=' + date : '/calendar';
  if (input === 'calendar' || input === 'Calendar') return calendar;
  if (input === 'notes' || input === 'Notes') return '/notes';
  if (input && !input.includes('\\') && /^\/(calendar|notes|records|lessons\/[\w-]+)(?:\?[^#]*)?$/.test(input)) return input;
  return lessonId && /^[\w-]+$/.test(lessonId) ? '/lessons/' + lessonId : '/notes';
}

export function newCaptureDraft(id: string, lessonId: string, origin: string): CaptureDraft {
  return { id, step: 'capture', chosenLessonId: lessonId, selectedDay: lessonId ? undefined : todayLocal(), entryContext: origin, originalText: '',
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
  if (draft.tieToLesson && !draft.chosenLessonId && !draft.newLesson) errors.push('Choose a lesson or add a missing lesson.');
  if (draft.chosenLessonId && !canCapture(lesson)) errors.push(LESSON_SELECTION_MESSAGE);
  const day = lesson?.date || draft.selectedDay || '';
  if (!isCalendarDate(day) && !draft.chosenLessonId) errors.push('Choose a date for this note.');
  if (draft.newLesson) {
    const { time, coach, location } = draft.newLesson;
    if (!time || !isPast(day, time)) errors.push('Choose a lesson time in the past.');
    if (!coach.trim()) errors.push('Enter the coach’s name.');
    if (!location.trim()) errors.push('Enter the lesson location.');
  }
  if (!captureOriginal(draft).trim()) errors.push(draft.step === 'summary' ? 'Add lesson notes before saving.' : 'Enter lesson notes before saving.');
  return errors;
}

export function readSummary(data: unknown) {
  if (!data || typeof data !== 'object') throw new Error('Invalid summary');
  const result = data as Record<string, unknown>;
  const lines = (part: unknown) => {
    if (!Array.isArray(part) || !part.every(line => typeof line === 'string')) throw new Error('Invalid summary');
    return part.join('\n');
  };
  const summary = { editedPracticeTopics: lines(result.practiceTopics), editedCoachReminders: lines(result.coachReminders) };
  if (result.aiSuggestions === undefined) return summary;
  if (!Array.isArray(result.aiSuggestions) || !result.aiSuggestions.every(line => typeof line === 'string')) throw new Error('Invalid suggestions');
  return { ...summary, aiSuggestions: [...new Set<string>(result.aiSuggestions)], includedSuggestions: [] as string[] };
}

export function extractReportedContent(text: string) {
  const sentences = text.trim().split(/\n+|(?<=[.!?。！？])\s*/u).map(s => s.trim()).filter(Boolean);
  const isReminder = (s: string) => /\b(?:my |the )?coach(?:es)?\s+(?:said|says|asked|told|reminded|suggested)|^coach reminders?\s*:|教練(?:說|提醒|建議|要求)|教练(?:说|提醒|建议|要求)/i.test(s);
  return { practiceTopics: sentences.filter(s => !isReminder(s)), coachReminders: sentences.filter(isReminder) };
}
