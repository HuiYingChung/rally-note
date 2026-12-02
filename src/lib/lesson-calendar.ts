import type { Lesson, LessonNote, LessonStatus } from './types';
import { effectiveLessonStatus, lessonStartMs, now, toLocalDate } from './clock';
import { isCalendarDate, noteDate } from './noteViews';

const rangeMonths = [1, 3, 6, 9, 12];
export const recordDateOptions = [
  { value: '', label: 'All dates' },
  ...rangeMonths.map(n => ({ value: 'past-' + n, label: 'Past ' + n + (n === 1 ? ' month' : ' months') })),
];

export function validMonth(value: string | null): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function validDateFilter(value: string | null): string {
  if (!value) return '';
  return recordDateOptions.some(option => option.value === value) || validMonth(value) || isCalendarDate(value) ? value : '';
}

export function validStatusFilter(value: string | null): '' | LessonStatus {
  return value === 'scheduled' || value === 'completed' || value === 'cancelled' ? value : '';
}

export function filterRecords(lessons: Lesson[], date: string, status: string, at = now()): Lesson[] {
  const months = rangeMonths.find(n => 'past-' + n === date);
  const today = toLocalDate(at);
  let start = '';
  if (months) {
    // Clamp the same day of the earlier month (March 31 → February 28 or 29).
    const limit = new Date(today + 'T12:00:00Z');
    limit.setUTCMonth(limit.getUTCMonth() - months + 1, 0);
    limit.setUTCDate(Math.min(Number(today.slice(8)), limit.getUTCDate()));
    start = limit.toISOString().slice(0, 10);
  }
  return lessons.filter(l => (start ? l.date >= start && l.date <= today : l.date.startsWith(date)) &&
    (!status || effectiveLessonStatus(l, at) === status))
    .sort((a, b) => b.date.localeCompare(a.date) || lessonStartMs(b) - lessonStartMs(a) || a.id.localeCompare(b.id));
}

export interface CalendarDay {
  lessons: Lesson[];
  notes: LessonNote[];
  completed: number;
}

export function calendarDays(lessons: Lesson[], notes: LessonNote[], at: Date) {
  const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
  const days = new Map<string, CalendarDay>();
  function dayFor(date: string) {
    let day = days.get(date);
    if (!day) {
      day = { lessons: [], notes: [], completed: 0 };
      days.set(date, day);
    }
    return day;
  }
  for (const lesson of lessons) {
    const status = effectiveLessonStatus(lesson, at);
    if (status === 'cancelled') continue;
    const day = dayFor(lesson.date);
    day.lessons.push(lesson);
    if (status === 'completed') day.completed++;
  }
  for (const note of notes) {
    if (note.kind !== 'cancelled') dayFor(noteDate(note, byId)).notes.push(note);
  }
  return days;
}
