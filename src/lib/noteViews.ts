import { toLocalDate } from './clock';
import type { Cancellation, Lesson, LessonNote } from './types';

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

type NoteArchives = ReadonlyMap<string, Cancellation>;

export function indexNoteArchives(cancellations: Cancellation[]): NoteArchives {
  const archives = new Map<string, Cancellation>();
  for (const event of cancellations) {
    if (event.archiveNoteId) archives.set(event.archiveNoteId, event);
  }
  return archives;
}

function cancellationFor(note: LessonNote, archives?: NoteArchives) {
  const event = archives?.get(note.id);
  return note.kind === 'cancelled' && event?.lessonId === note.lessonId ? event : undefined;
}

export function noteDate(note: LessonNote, lessons: ReadonlyMap<string, Lesson>, archives?: NoteArchives): string {
  return cancellationFor(note, archives)?.sessionDate || lessons.get(note.lessonId)?.date || note.date || toLocalDate(new Date(note.createdAt));
}

export function noteTime(note: LessonNote, lessons: ReadonlyMap<string, Lesson>, archives?: NoteArchives): string {
  return cancellationFor(note, archives)?.sessionTime || lessons.get(note.lessonId)?.time || '';
}

export function sortLessonNotes(notes: LessonNote[], lessons: ReadonlyMap<string, Lesson>, archives?: NoteArchives): LessonNote[] {
  return [...notes].sort((a, b) => {
    return noteDate(b, lessons, archives).localeCompare(noteDate(a, lessons, archives)) ||
      noteTime(b, lessons, archives).localeCompare(noteTime(a, lessons, archives)) ||
      b.createdAt - a.createdAt || a.id.localeCompare(b.id);
  });
}

export function filterLessonNotes(notes: LessonNote[], lessons: ReadonlyMap<string, Lesson>, date: string, lessonId = '', archives?: NoteArchives) {
  return notes.filter(note => {
    if (lessonId && note.lessonId !== lessonId) return false;
    if (date === 'cancelled') return note.kind === 'cancelled';
    return !date || noteDate(note, lessons, archives) === date;
  });
}

export function noteTextError(kind: LessonNote['kind'], text: string): string {
  return kind === 'regular' && !text.trim() ? 'Enter lesson notes before saving.' : '';
}
