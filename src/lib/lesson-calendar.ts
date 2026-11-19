import type { Lesson, LessonNote, LessonStatus } from './types';
import { effectiveLessonStatus, formatDisplayDate, lessonStartMs, now } from './clock';

export function validMonth(value: string | null): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function validDateFilter(value: string | null): string {
  if (!value) return '';
  if (validMonth(value)) return value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const parsed = new Date(value + 'T12:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : '';
}

export function validStatusFilter(value: string | null): '' | LessonStatus {
  return value === 'scheduled' || value === 'completed' || value === 'cancelled' ? value : '';
}

export function filterRecords(lessons: Lesson[], date: string, status: string, at = now()): Lesson[] {
  return lessons.filter(l => (!date || l.date.startsWith(date)) && (!status || effectiveLessonStatus(l, at) === status))
    .sort((a, b) => b.date.localeCompare(a.date) || lessonStartMs(b) - lessonStartMs(a) || a.id.localeCompare(b.id));
}

export function recordDateOptions(lessons: Lesson[], selected: string) {
  const months = [...new Set(lessons.map(l => l.date.slice(0, 7)).filter(validMonth))].sort();
  const options = [...new Set(['2026-11', '2026-11-17', '2026-10', '2026-12', ...months, selected].filter(Boolean))];
  return options.map(value => ({
    value,
    label: validMonth(value) ? new Date(value + '-01T12:00Z').toLocaleDateString('en-US', {
      timeZone: 'UTC', month: 'long', year: 'numeric',
    }) : formatDisplayDate(value),
  }));
}

export function calendarDateDestination(date: string, lessons: Lesson[], notes: LessonNote[]) {
  const day = lessons.filter(l => l.date === date);
  const ids = new Set(day.map(l => l.id));
  const hasNote = notes.some(n => ids.has(n.lessonId));
  if (hasNote && day.every(l => l.status === 'cancelled')) return '/notes?date=' + date;
  if (day.length > 1 || (day.length && hasNote)) return '/records?date=' + date;
  return day.length ? '/lessons/' + encodeURIComponent(day[0].id) : null;
}
