import { getDB } from './db';
import { checkJournalRevision } from './journal-session';

export interface LessonFavorites {
  coaches: string[];
  locations: string[];
  times: string[];
}

export const maxLessonFavorites = 5;
const keys = {
  coaches: 'rally-note:favorite-coaches',
  locations: 'rally-note:favorite-locations',
  times: 'rally-note:favorite-times',
};
const timeFormat = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function cleanFavorites(values: unknown): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(values)) return result;
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const name = value.trim();
    const key = name.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

export async function getLessonFavorites(): Promise<LessonFavorites> {
  const db = await getDB();
  const tx = db.transaction('appMeta');
  const [coaches, locations, times] = await Promise.all([
    tx.store.get(keys.coaches), tx.store.get(keys.locations), tx.store.get(keys.times), tx.done,
  ]);
  return {
    coaches: cleanFavorites(coaches?.favorites).slice(0, maxLessonFavorites),
    locations: cleanFavorites(locations?.favorites).slice(0, maxLessonFavorites),
    times: Array.isArray(times?.favorites)
      ? [...new Set(times.favorites.filter(value => typeof value === 'string' && timeFormat.test(value)))].slice(0, maxLessonFavorites)
      : [],
  };
}

export async function saveLessonFavorites(list: keyof LessonFavorites, values: readonly string[]): Promise<string[]> {
  if (list === 'times' && values.some(value => value.trim() && !timeFormat.test(value.trim()))) {
    throw new Error('Choose a valid time.');
  }
  const favorites = cleanFavorites(values);
  if (favorites.length > maxLessonFavorites) throw new Error('Save up to five favorite ' + list + '.');
  const db = await getDB();
  const tx = db.transaction('appMeta', 'readwrite');
  await checkJournalRevision(tx.store);
  const id = keys[list];
  await Promise.all([favorites.length ? tx.store.put({ id, favorites }) : tx.store.delete(id), tx.done]);
  return favorites;
}
