import { getDB } from './db';
import { journalWrite } from './journal-session';
import { effectiveLessonStatus, lessonStartMs, now } from './clock';
import type { Lesson } from './types';

type PlanFields = Pick<Lesson, 'date' | 'time' | 'coach' | 'location' | 'planNotes'>;

export function rescheduleTimeError(target: Pick<Lesson, 'date' | 'time' | 'timezone'>, at: Date): string {
  const start = lessonStartMs(target);
  if (!Number.isFinite(start)) return 'Choose a valid local lesson time.';
  return start <= at.getTime() ? 'Choose a future date and time to reschedule this lesson.' : '';
}

export function applyReschedule(current: Lesson | undefined, expectedVersion: number, fields: PlanFields, at: Date): Lesson {
  if (!current || current.updatedAt !== expectedVersion || effectiveLessonStatus(current, at) !== 'scheduled') {
    throw new Error('This lesson changed or is no longer scheduled. Reopen the lesson record before editing.');
  }
  const error = rescheduleTimeError({ ...fields, timezone: current.timezone }, at);
  if (error) throw new Error(error);
  return { ...current, ...fields, updatedAt: Math.max(current.updatedAt + 1, at.getTime()) };
}

export async function rescheduleLesson(id: string, expectedVersion: number, fields: PlanFields): Promise<void> {
  const db = await getDB();
  const tx = await journalWrite(db, ['lessons']);
  const lessons = tx.objectStore('lessons');
  const current = await lessons.get(id);
  const updated = applyReschedule(current, expectedVersion, fields, now());
  await lessons.put(updated);
  await tx.done;
}
