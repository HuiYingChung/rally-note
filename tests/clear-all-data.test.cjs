const test = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');
const dbApi = require('../src/lib/db');
const { journalResetKey, clearAllData, syncJournalSession } = require('../src/lib/clear-all-data');
const { getLessonFavorites, saveLessonFavorites } = require('../src/lib/lesson-favorites');
const { seedIfNeeded } = require('../src/lib/seed');
const { openJournalSession } = require('../src/lib/journal-session');

const stores = ['lessons', 'lessonNotes', 'coachQuestions', 'noteQuestionLinks', 'cancellations', 'workingState'];
const capture = 'capture-12345678';
const foreign = 'capture-foreign12345';
function storage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    get length() { return values.size; },
    key: i => Array.from(values.keys())[i] ?? null,
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: k => values.delete(k),
  };
}
function setup(t) {
  openJournalSession(undefined);
  t.after(() => openJournalSession(undefined));
  const db = database(Object.fromEntries([...stores, 'teachingCards','appMeta'].map(name => [name, []])));
  t.mock.method(dbApi, 'getDB', async () => db);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const localStorage = storage({'another-app': 'preserve', 'rally-note-seeded-v1': '1'});
  const sessionStorage = storage({
    [capture]: JSON.stringify({id:capture, originalText:'draft', entryContext:'/calendar'}),
    [foreign]: JSON.stringify({application:'other'}),
    'rally-note:question-list:undo':'undo', 'rally-note:ai-failure:hash':'failure', 'rally-note:question-draft:[]':'draft',
    'another-app':'preserve',
  });
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage,sessionStorage}});
  t.after(() => { if (original) Object.defineProperty(globalThis,'window',original); else delete globalThis.window; });
  return {db, localStorage, sessionStorage};
}

test('clearing removes journal and session data atomically, retains teaching cards, and allows an empty journal to start again', async t => {
  const {db, localStorage, sessionStorage} = setup(t);
  await seedIfNeeded();
  await saveLessonFavorites('coaches', ['Favorite Coach']);
  await saveLessonFavorites('locations', ['Favorite Court']);
  await saveLessonFavorites('times', ['07:30']);
  const cards = structuredClone(db.state.teachingCards);
  db.state.teachingCards.set('custom-card',{id:'custom-card',title:'Private practice idea'});
  db.state.workingState.set(capture,{id:capture});
  db.state.cancellations.set('cancel',{id:'cancel'});
  await clearAllData();
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: [], times: [] });
  assert.ok(stores.every(name => db.state[name].size === 0));
  assert.deepEqual(db.state.teachingCards,cards);
  const revision = db.state.appMeta.get(journalResetKey).revision;
  assert.ok(revision);
  assert.equal(localStorage.getItem(journalResetKey),revision);
  assert.equal(localStorage.getItem('rally-note-seeded-v1'),null);
  assert.equal(localStorage.getItem('another-app'),'preserve');
  assert.equal(sessionStorage.getItem('another-app'),'preserve');
  assert.equal(sessionStorage.getItem(foreign),JSON.stringify({application:'other'}));
  assert.equal(sessionStorage.length,3);
  assert.equal(sessionStorage.getItem(journalResetKey),revision);
  const retained = {id:'fresh',originalText:'new entry'};
  db.state.lessonNotes.set(retained.id,retained);
  assert.equal(await seedIfNeeded(),revision);
  assert.deepEqual([...db.state.lessonNotes.values()],[retained]);
  assert.equal(db.state.lessons.size,0);
  // A new draft written after the reset survives the next ordinary page load.
  sessionStorage.setItem('rally-note:question-draft:[]','new');
  syncJournalSession(revision);
  assert.equal(sessionStorage.getItem('rally-note:question-draft:[]'),'new');
});

test('reset and first entry never race sample lessons back into an explicitly cleared journal', async t => {
  const {db} = setup(t);
  await Promise.all([clearAllData(),seedIfNeeded()]);
  assert.ok(db.state.teachingCards.size>0);
  assert.ok(stores.every(name=>db.state[name].size===0));
  openJournalSession(db.state.appMeta.get(journalResetKey).revision);
  await Promise.all([seedIfNeeded(),clearAllData()]);
  assert.ok(stores.every(name=>db.state[name].size===0));
});

test('writes queued by a pre-clear tab cannot restore drafts, notes, questions or settings', async t => {
  const { db } = setup(t);
  t.mock.method(require('idb'), 'openDB', async () => db);
  const { newCaptureDraft } = require('../src/lib/noteCapture');
  const { commitCapturedNote } = require('../src/lib/captureStorage');
  const { saveCoachQuestion } = require('../src/lib/question-store');
  const draft = { ...newCaptureDraft(capture, '', '/notes'), originalText: 'Practice before the reset.' };
  await dbApi.saveWorkingState(draft);
  await clearAllData();
  for (const operation of [
    () => dbApi.saveWorkingState(draft), () => commitCapturedNote(draft, false),
    () => saveCoachQuestion({ id: 'old-question', wording: 'Old question?' }),
    () => saveLessonFavorites('locations', ['Old court']), () => clearAllData(),
  ]) await assert.rejects(operation(), /journal was cleared/);
  assert.ok(stores.every(name => db.state[name].size === 0));
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: [], times: [] });
  openJournalSession(await seedIfNeeded());
  await commitCapturedNote({ ...draft, id: 'capture-newjournal', originalText: 'A fresh note.' }, false);
  assert.equal(db.state.lessonNotes.get('note-newjournal').originalText, 'A fresh note.');
});

test('a returning tab discards its pre-reset undo and drafts before restoring a page', async t => {
  const {sessionStorage} = setup(t);
  await clearAllData();
  const revision = await seedIfNeeded();
  window.sessionStorage = storage({
    'rally-note:question-list:undo':'old undo',
    'rally-note:question-draft:[]':'old question',
    [capture]:JSON.stringify({id:capture,originalText:'old note',entryContext:'/notes'}),
    [foreign]:'other application data',
    [journalResetKey]:'earlier revision',
  });
  syncJournalSession(revision);
  assert.equal(window.sessionStorage.length,2);
  assert.equal(window.sessionStorage.getItem(foreign),'other application data');
  assert.equal(window.sessionStorage.getItem(journalResetKey),sessionStorage.getItem(journalResetKey));
});

test('a failed clear keeps all records and drafts intact so the operation can be retried', async t => {
  const {db,sessionStorage} = setup(t);
  await seedIfNeeded();
  await saveLessonFavorites('locations', ['My Court']);
  await saveLessonFavorites('times', ['21:15']);
  const before=structuredClone(db.state);
  db.failWrite='coachQuestions';
  await assert.rejects(clearAllData(),/Write failed/);
  assert.deepEqual(db.state,before);
  assert.ok(sessionStorage.getItem(capture));
  db.failWrite='';
  await clearAllData();
  assert.ok(stores.every(name=>db.state[name].size===0));
});
