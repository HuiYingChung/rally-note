import type { IDBPDatabase, StoreNames } from 'idb';
import type { RallyNoteDB } from './db';

export const journalResetKey = 'rally-note:journal-reset';
let openedRevision: string | undefined;
let closed = false;

// Only the startup gate establishes the revision for this document. Pending
// work from a cleared tab keeps its original revision until the page reloads.
export function openJournalSession(revision: string | undefined) {
  openedRevision = revision;
  closed = false;
}

export function closeJournalSession() {
  closed = true;
}

export function journalSessionIsOpen() {
  return !closed;
}

export async function checkJournalRevision(meta: { get(id: string): Promise<{ revision?: string } | undefined> }) {
  const reset = await meta.get(journalResetKey);
  if (reset?.revision !== openedRevision) {
    closeJournalSession();
    if (typeof window !== 'undefined') window.dispatchEvent?.(new Event('rallynote-journal-changed'));
    throw new Error('This journal was cleared. Reopen the journal before making changes.');
  }
}

export async function journalWrite(db: IDBPDatabase<RallyNoteDB>, stores: StoreNames<RallyNoteDB>[]) {
  const tx = db.transaction([...stores, 'appMeta'], 'readwrite');
  await checkJournalRevision(tx.objectStore('appMeta'));
  return tx;
}
