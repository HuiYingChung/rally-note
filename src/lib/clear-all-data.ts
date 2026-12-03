import { getDB } from './db';
import { reviewedTeachingCards } from './knowledge';
import { checkJournalRevision, closeJournalSession, journalResetKey } from './journal-session';

export { journalResetKey };
const journalStores = [
  'lessons', 'lessonNotes', 'coachQuestions', 'noteQuestionLinks', 'cancellations', 'workingState',
] as const;

function isCaptureDraft(key: string, storage: Storage): boolean {
  // Earlier versions saved draft IDs directly, without a RallyNote prefix.
  if (!/^capture-[a-zA-Z0-9-]{8,80}$/.test(key)) return false;
  try {
    const draft = JSON.parse(storage.getItem(key) || 'null');
    return draft?.id === key && typeof draft.originalText === 'string' && typeof draft.entryContext === 'string';
  } catch { return false; }
}

/** Each tab owns its session storage. Also clean tabs reopened after an earlier reset. */
export function syncJournalSession(revision: string | undefined) {
  if (!revision) return;
  try {
    const storage = window.sessionStorage;
    if (storage.getItem(journalResetKey) === revision) return;
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key && (key.startsWith('rally-note:question-draft:') || key.startsWith('rally-note:ai-failure:') ||
          key === 'rally-note:question-list:undo' || isCaptureDraft(key, storage))) {
        storage.removeItem(key);
      }
    }
    storage.setItem(journalResetKey, revision);
  } catch { /* When session storage becomes available, the durable revision triggers cleanup again. */ }
}

export async function clearAllData(): Promise<void> {
  const db = await getDB();
  const revision = crypto.randomUUID();
  const tx = db.transaction([...journalStores, 'appMeta', 'teachingCards'], 'readwrite');
  const cards = tx.objectStore('teachingCards');
  const meta = tx.objectStore('appMeta');
  await checkJournalRevision(meta);
  await Promise.all([
    ...journalStores.map(name => tx.objectStore(name).clear()),
    cards.clear(),
    ...reviewedTeachingCards.map(card => cards.put(card)),
    meta.clear(),
    meta.put({ id: journalResetKey, revision }),
    tx.done,
  ]);
  closeJournalSession();
  syncJournalSession(revision);
  try {
    window.localStorage.removeItem('rally-note-seeded-v1');
    // Notify other live tabs without touching storage belonging to other apps.
    window.localStorage.setItem(journalResetKey, revision);
  } catch { /* Other tabs also check IndexedDB when focused or restored. */ }
}
