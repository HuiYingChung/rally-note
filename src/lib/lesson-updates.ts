import { getDB } from './db';
import { effectiveLessonStatus, now } from './clock';
import type { Lesson } from './types';

type PlanFields = Pick<Lesson, 'date' | 'time' | 'coach' | 'location' | 'planNotes'>;

export function applyReschedule(current: Lesson | undefined, expectedVersion: number, fields: PlanFields, at: Date): Lesson {
  if (!current || current.updatedAt !== expectedVersion || effectiveLessonStatus(current, at) !== 'scheduled') {
    throw new Error('This lesson changed or is no longer scheduled. Reopen the lesson record before editing.');
  }
  return { ...current, ...fields, updatedAt: Math.max(current.updatedAt + 1, at.getTime()) };
}

export async function rescheduleLesson(id: string, expectedVersion: number, fields: PlanFields): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('lessons', 'readwrite');
  const current = await tx.store.get(id);
  const updated = applyReschedule(current, expectedVersion, fields, now());
  await tx.store.put(updated);
  await tx.done;
}
