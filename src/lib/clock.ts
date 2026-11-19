import type { Lesson, LessonStatus } from './types';

export const TIMEZONE = 'America/Chicago';
const reference = '2026-11-18T18:00:00.000Z';
const configured = process.env.NEXT_PUBLIC_REFERENCE_CLOCK;
const configuredInstant = configured === 'true' ? Date.parse(reference) :
  configured && /(?:Z|[+-]\d\d:\d\d)$/i.test(configured) ? Date.parse(configured) : NaN;
let referenceMs = configuredInstant;

export function enableReferenceClock(instant = new Date(reference)): void {
  referenceMs = instant.getTime();
}

export function now(): Date { return new Date(Number.isFinite(referenceMs) ? referenceMs : Date.now()); }
export function nowMs(): number { return now().getTime(); }

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallParts(d: Date, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, calendar: 'gregory', numberingSystem: 'latn',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(zone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(d).map(({ type, value }) => [type, value]));
}

export function toLocalDate(d: Date, tz = TIMEZONE): string {
  const p = wallParts(d, tz);
  return `${p.year}-${p.month}-${p.day}`;
}
export function toLocalTime(d: Date, tz = TIMEZONE): string {
  const p = wallParts(d, tz);
  return `${p.hour}:${p.minute}`;
}
export function todayLocal(tz = TIMEZONE): string { return toLocalDate(now(), tz); }

type SessionTime = Pick<Lesson, 'date' | 'time' | 'timezone'>;
const instantCache = new Map<string, number>();

/** Resolve a civil time in the lesson's zone. Use the first occurrence of a repeated fall-back hour. */
export function lessonStartMs({ date, time, timezone = TIMEZONE }: SessionTime): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const key = `${timezone}|${date}|${time}`;
  const cached = instantCache.get(key);
  if (cached !== undefined) return cached;
  const civil = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(civil)) return NaN;
  const candidates: number[] = [];
  try {
    for (const delta of [-86400000, 86400000]) {
      const probe = civil + delta;
      const p = wallParts(new Date(probe), timezone);
      const probeWall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
      const instant = civil - (probeWall - probe);
      const local = wallParts(new Date(instant), timezone);
      if (`${local.year}-${local.month}-${local.day}` === date && `${local.hour}:${local.minute}` === time) {
        candidates.push(instant);
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  const result = candidates.length ? Math.min(...candidates) : NaN;
  if (instantCache.size >= 4096) instantCache.clear();
  instantCache.set(key, result);
  return result;
}

export function isPast(date: string, time: string, tz = TIMEZONE, at = now()): boolean {
  return lessonStartMs({ date, time, timezone: tz }) <= at.getTime();
}

export function effectiveLessonStatus(lesson: Lesson, at = now()): LessonStatus {
  return lesson.status === 'scheduled' && isPast(lesson.date, lesson.time, lesson.timezone, at)
    ? 'completed' : lesson.status;
}

export function nextScheduledLesson(lessons: Lesson[], at = now()): Lesson | undefined {
  return lessons.filter(l => l.status === 'scheduled' && lessonStartMs(l) > at.getTime())
    .sort((a, b) => lessonStartMs(a) - lessonStartMs(b) || a.id.localeCompare(b.id))[0];
}

export function formatDisplayDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function formatDisplayTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
