import type { Lesson, LessonNote } from './types';

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const stamp = Date.parse(value + 'T12:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value;
}

export function monthDays(month: string): { firstWeekday: number; days: string[] } {
  const first = new Date(month + '-01T12:00:00Z');
  const next = new Date(first);
  next.setUTCMonth(first.getUTCMonth() + 1, 0);
  const days = Array.from({ length: next.getUTCDate() }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
  return { firstWeekday: first.getUTCDay(), days };
}

export function shiftMonth(month: string, offset: number): string {
  const date = new Date(month + '-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function sortLessonNotes(notes: LessonNote[], lessons: Map<string, Lesson>): LessonNote[] {
  return [...notes].sort((a, b) => {
    const first = lessons.get(a.lessonId);
    const second = lessons.get(b.lessonId);
    return (second?.date || '').localeCompare(first?.date || '') ||
      (second?.time || '').localeCompare(first?.time || '') ||
      b.createdAt - a.createdAt || a.id.localeCompare(b.id);
  });
}

export function filterLessonNotes(notes: LessonNote[], lessons: Map<string, Lesson>, date: string, lessonId = '') {
  return notes.filter(note => {
    if (lessonId && note.lessonId !== lessonId) return false;
    if (date === 'cancelled') return note.kind === 'cancelled';
    return !date || lessons.get(note.lessonId)?.date === date;
  });
}

export function noteTextError(kind: LessonNote['kind'], text: string): string {
  return kind === 'regular' && !text.trim() ? 'Enter lesson notes before saving.' : '';
}
