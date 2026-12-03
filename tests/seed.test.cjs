const test = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');
const dbApi = require('../src/lib/db');
const { reviewedTeachingCards } = require('../src/lib/knowledge');
const { seedIfNeeded, canRestoreSampleData, restoreSampleData } = require('../src/lib/seed');
const { clearAllData, journalResetKey } = require('../src/lib/clear-all-data');
const { openJournalSession } = require('../src/lib/journal-session');

const marker = 'phase1-seed-v2';
const legacyMarker = 'rally-note-seeded-v1';
const doubles = 'topic-doublesdefence';
const serve = 'topic-shortserve';

function setup(t, initial = {}, legacyFlag = false) {
  const db = database({
    appMeta: [], lessons: [], lessonNotes: [], coachQuestions: [], noteQuestionLinks: [],
    cancellations: [], teachingCards: [], workingState: [], ...initial,
  });
  t.mock.method(dbApi, 'getDB', async () => db);
  openJournalSession(db.state.appMeta.get(journalResetKey)?.revision);
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { pathname: '/questions' },
      localStorage: { getItem: key => key === legacyMarker && legacyFlag ? '1' : null },
    },
  });
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'window', prior);
    else delete globalThis.window;
  });
  return db;
}

function lesson(id) {
  return {
    id, date: '2026-11-20', time: '14:00', timezone: 'America/Chicago',
    status: 'scheduled', coach: 'Morgan', location: 'My court', createdAt: 1, updatedAt: 1,
  };
}

function note(id, originalText, extra = {}) {
  return {
    id, lessonId: 'legacy-lesson', kind: 'regular', originalText,
    practiceTopics: '', coachReminders: '', topicIds: [], createdAt: 1, updatedAt: 1, ...extra,
  };
}

function question(id, sourceNoteId) {
  return { id, sourceNoteId, wording: 'Saved wording', status: 'resolved', listVisible: false, createdAt: 1, updatedAt: 1 };
}

test('direct first entry initializes the shared sample journal, independent of Calendar', async t => {
  // March 13 at 11:30 p.m. in Chicago, the night before the spring clock change.
  const clock = t.mock.method(Date, 'now', () => Date.parse('2027-03-14T05:30:00Z'));
  const { state } = setup(t);
  await Promise.all([seedIfNeeded(), seedIfNeeded()]);
  assert.ok(state.appMeta.has(marker));
  assert.equal(state.lessons.size, 6);
  assert.equal(state.lessonNotes.size, 3);
  assert.equal(state.coachQuestions.size, 2);
  assert.equal(state.noteQuestionLinks.size, 2);
  assert.deepEqual([...state.lessons.values()].map(l => l.date + ' ' + l.time).sort(), [
    '2027-02-22 10:00', '2027-03-01 10:00', '2027-03-08 10:00',
    '2027-03-12 10:00', '2027-03-12 18:00', '2027-03-15 10:00',
  ]);
  for (const n of state.lessonNotes.values()) assert.ok(state.lessons.has(n.lessonId));
  for (const link of state.noteQuestionLinks.values()) {
    assert.ok(state.lessonNotes.has(link.noteId));
    assert.ok(state.coachQuestions.has(link.questionId));
  }
  assert.equal(state.coachQuestions.get('q-doubles-space').targetLessonId, 'lesson-nov20-2026');

  // Initialization deliberately does not replay once users have edited the journal.
  state.lessonNotes.delete('note-nov13-lift');
  state.coachQuestions.get('q-doubles-space').wording = 'My revised question';
  const saved = structuredClone(state);
  clock.mock.mockImplementation(() => Date.parse('2027-04-01T18:00:00Z'));
  await seedIfNeeded();
  assert.deepEqual(state, saved);
});

for (const legacyFlag of [true, false]) {
  test('v1 with deleted sample notes and questions stays empty ' + (legacyFlag ? 'with' : 'without') + ' the browser flag', async t => {
    const changedLesson = lesson('lesson-nov20-2026');
    const { state } = setup(t, { lessons: [changedLesson] }, legacyFlag);
    await seedIfNeeded();
    assert.deepEqual(state.lessons.get(changedLesson.id), changedLesson);
    assert.equal(state.lessons.get('lesson-nov13-2026').date, '2026-11-13');
    assert.equal(state.lessonNotes.size, 0);
    assert.equal(state.coachQuestions.size, 0);
    assert.equal(state.noteQuestionLinks.size, 0);
    assert.ok(state.appMeta.has(marker));
  });
}

test('a custom lesson saved before v1 initialization does not suppress example notes', async t => {
  const custom = lesson('user-lesson');
  const customNote = note('user-note', 'My own notes', { lessonId: custom.id });
  const { state } = setup(t, { lessons: [custom], lessonNotes: [customNote] }, true);
  await seedIfNeeded();
  assert.deepEqual(state.lessons.get(custom.id), custom);
  assert.deepEqual(state.lessonNotes.get(customNote.id), customNote);
  assert.equal(state.lessons.size, 7);
  assert.equal(state.lessonNotes.size, 4);
  assert.equal(state.coachQuestions.size, 2);
  assert.equal(state.noteQuestionLinks.size, 2);
});

test('upgrading replaces the obsolete unsourced card with its reviewed, attributed version', async t => {
  const customCard = { id: 'local-reference', sourceAuthor: 'Club coach', sourceUrl: 'https://example.org/club' };
  const { state } = setup(t, { teachingCards: [
    { id: doubles, sourceAuthor: 'RallyNote knowledge base' },
    { id: serve, sourceAuthor: 'RallyNote knowledge base' }, customCard,
  ] });
  await seedIfNeeded();
  const card = state.teachingCards.get(doubles);
  assert.equal(card.sourceAuthor, 'UGA PEDB Program');
  assert.equal(card.sourceUrl, 'https://open.online.uga.edu/badminton/chapter/strategies/');
  assert.equal(card.sourceSection, 'Doubles');
  assert.equal(card.license, 'CC BY 4.0');
  assert.match(card.attribution, /UGA PEDB Program/);
  assert.match(card.adaptationNote, /adapted/i);
  assert.match(card.reviewDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(card.contentVersion);
  assert.deepEqual(state.teachingCards.get(serve), reviewedTeachingCards.find(c => c.id === serve));
  assert.deepEqual(state.teachingCards.get(customCard.id), customCard);
});

test('existing journals receive all 100 cards while local notes and custom cards survive', async t => {
  const customCard = { id: 'my-club-card', sourceAuthor: 'Club coach' };
  const saved = note('my-note', 'My original text', { topicIds: [serve] });
  const { state } = setup(t, {
    appMeta: [{ id: marker }, { id: 'phase3-reviewed-teaching-cards-v1' }, { id: 'legacy-cancellation-assignments-v1' }], lessonNotes: [saved],
    teachingCards: [{ id: doubles, sourceAuthor: 'RallyNote knowledge base' }, customCard],
  });
  await Promise.all([seedIfNeeded(), seedIfNeeded()]);
  assert.equal(reviewedTeachingCards.length, 100);
  for (const card of reviewedTeachingCards) assert.deepEqual(state.teachingCards.get(card.id), card);
  assert.deepEqual(state.teachingCards.get(customCard.id), customCard);
  assert.deepEqual([...state.lessonNotes.values()], [saved]);
  assert.equal(state.lessons.size, 0);
});

test('legacy references are detached only when missing and topic backfill preserves the journal', async t => {
  const keptArchive = note('current-archive', 'Short serve', { kind: 'cancelled' });
  const manual = note('already-classified', 'Short serve', { topicIds: ['personal-topic'] });
  const retained = note('uncategorized', 'Practised a short serve', { coachReminders: 'Stand side by side' });
  const qGone = question('stale-question', 'deleted-note');
  const qKept = question('valid-question', retained.id);
  const oldEvent = { id: 'old-event', lessonId: 'old-lesson', sessionDate: '2026-11-03', reason: 'Rain', archiveNoteId: 'deleted-archive' };
  const currentEvent = { ...oldEvent, id: 'current-event', archiveNoteId: keptArchive.id };
  const { state } = setup(t, {
    lessons: [lesson('lesson-nov20-2026')],
    lessonNotes: [keptArchive, manual, retained],
    coachQuestions: [qGone, qKept], cancellations: [oldEvent, currentEvent],
  }, true);
  await seedIfNeeded();
  const { sourceNoteId, ...qExpected } = qGone;
  const { archiveNoteId, ...historyExpected } = oldEvent;
  assert.deepEqual(state.coachQuestions.get(qGone.id), qExpected);
  assert.deepEqual(state.coachQuestions.get(qKept.id), qKept);
  assert.deepEqual(state.cancellations.get(oldEvent.id), historyExpected);
  assert.deepEqual(state.cancellations.get(currentEvent.id), currentEvent);
  assert.deepEqual(state.lessonNotes.get(retained.id), { ...retained, topicIds: [doubles, serve] });
  assert.deepEqual(state.lessonNotes.get(manual.id), manual);
  assert.deepEqual(state.lessonNotes.get(keptArchive.id), keptArchive);
});

test('a failed first initialization rolls back so the same journal can retry', async t => {
  const db = setup(t);
  db.failWrite = 'teachingCards';
  await assert.rejects(seedIfNeeded(), /Write failed/);
  assert.equal(db.state.lessons.size, 0);
  assert.equal(db.state.appMeta.size, 0);
  db.failWrite = '';
  await seedIfNeeded();
  assert.ok(db.state.appMeta.has(marker));
  assert.equal(db.state.lessonNotes.size, 3);
});

test('only an explicit restore after clearing brings back the built-in examples', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2027-03-14T05:30:00Z'));
  const { state } = setup(t, {
    appMeta: [{ id: 'rally-note:favorite-coaches', favorites: ['My coach'] }],
    lessons: [lesson('private-lesson')], lessonNotes: [note('private-note', 'My practice')],
    coachQuestions: [question('private-question', 'private-note')], workingState: [{ id: 'private-draft' }],
  });
  assert.equal(await canRestoreSampleData(), false);
  assert.equal(await restoreSampleData(), false);
  assert.equal(state.lessons.size, 1);
  await clearAllData();
  assert.equal(await canRestoreSampleData(), true);
  const revision = await seedIfNeeded();
  openJournalSession(revision);
  assert.ok(revision);
  assert.equal(state.lessons.size, 0);
  assert.equal(state.lessonNotes.size, 0);
  assert.equal(await canRestoreSampleData(), true);
  const outcomes = await Promise.all([restoreSampleData(), restoreSampleData()]);
  assert.deepEqual(outcomes.sort(), [false, true]);
  assert.equal(state.lessons.size, 6);
  assert.equal(state.lessonNotes.size, 3);
  assert.equal(state.coachQuestions.size, 2);
  assert.equal(state.noteQuestionLinks.size, 2);
  assert.equal(state.lessons.get('lesson-nov20-2026').date, '2027-03-15');
  assert.equal(state.lessons.has('private-lesson'), false);
  assert.equal(state.lessonNotes.has('private-note'), false);
  assert.equal(state.coachQuestions.has('private-question'), false);
  assert.equal(state.workingState.size, 0);
  assert.equal(state.appMeta.has('rally-note:favorite-coaches'), false);
  assert.equal(state.appMeta.get(journalResetKey).revision, revision);
  assert.equal(await canRestoreSampleData(), false);
  state.lessonNotes.delete('note-nov13-lift');
  assert.equal(await seedIfNeeded(), revision);
  assert.equal(state.lessonNotes.has('note-nov13-lift'), false);
  assert.equal(await restoreSampleData(), false);
  await clearAllData();
  assert.equal(await canRestoreSampleData(), true);
  openJournalSession(await seedIfNeeded());
  assert.equal(await restoreSampleData(), true);
  assert.equal(state.lessonNotes.size, 3);
  assert.equal(await canRestoreSampleData(), false);
});

test('restoring samples preserves personal records, links, favorites and drafts created after a clear', async t => {
  const personalQuestion = question('private-question', 'private-note');
  const personalLesson = lesson('private-lesson');
  const personalNote = note('private-note', 'My later notes', { lessonId: personalLesson.id });
  const personalLink = { noteId: personalNote.id, questionId: personalQuestion.id, wording: personalQuestion.wording, status: personalQuestion.status };
  const favourite = { id: 'rally-note:favorite-times', favorites: ['09:00'] };
  const reset = { id: journalResetKey, revision: 'old-clear' };
  const draft = { id: 'new-draft', originalText: 'Private draft' };
  const { state } = setup(t, {
    appMeta: [reset, favourite], lessons: [personalLesson],
    lessonNotes: [personalNote], coachQuestions: [personalQuestion],
    noteQuestionLinks: [personalLink], workingState: [draft],
  });
  assert.equal(await restoreSampleData(), true);
  assert.deepEqual(state.appMeta.get(favourite.id), favourite);
  assert.deepEqual(state.appMeta.get(reset.id), reset);
  assert.deepEqual(state.workingState.get(draft.id), draft);
  assert.deepEqual(state.lessons.get(personalLesson.id), personalLesson);
  assert.deepEqual(state.lessonNotes.get(personalNote.id), personalNote);
  assert.deepEqual(state.coachQuestions.get(personalQuestion.id), personalQuestion);
  assert.deepEqual(state.noteQuestionLinks.get(String([personalNote.id, personalQuestion.id])), personalLink);
  assert.equal(state.lessons.size, 7);
  assert.equal(state.lessonNotes.size, 4);
  assert.equal(state.coachQuestions.size, 3);
  assert.equal(state.noteQuestionLinks.size, 3);
  const saved = structuredClone(state);
  assert.equal(await restoreSampleData(), false);
  assert.deepEqual(state, saved);
});

test('a failed explicit restore rolls back examples and retains personal data for retry', async t => {
  const db = setup(t, { appMeta: [{ id: journalResetKey, revision: 'earlier-version-clear' }], lessons: [lesson('private-lesson')] });
  assert.equal(await canRestoreSampleData(), true);
  const saved = structuredClone(db.state);
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(restoreSampleData(), /Write failed/);
  assert.deepEqual(db.state, saved);
  assert.equal(await canRestoreSampleData(), true);
  db.failWrite = '';
  assert.equal(await restoreSampleData(), true);
  assert.equal(db.state.lessons.size, 7);
  assert.equal(db.state.noteQuestionLinks.size, 2);
  assert.equal(await canRestoreSampleData(), false);
});

function cancelledLesson(id) {
  return { ...lesson(id), status: 'cancelled' };
}

function cancellation(id, cancelled, archiveNoteId) {
  const event = {
    id, lessonId: cancelled.id, sessionDate: cancelled.date, sessionTime: cancelled.time,
    reason: 'Weather', cancelledAt: 123,
  };
  return archiveNoteId ? { ...event, archiveNoteId } : event;
}

function assigned(id, lessonId, extras = {}) {
  return {
    id, targetLessonId: lessonId, wording: 'Current ' + id, status: 'resolved',
    listVisible: false, createdAt: 10, updatedAt: 20, ...extras,
  };
}

test('the repair upgrades an already initialized journal and preserves earlier cancellation snapshots', async t => {
  const session = cancelledLesson('cancelled');
  const archived = note('archive', 'Personal notes', { lessonId: session.id, kind: 'cancelled' });
  const source = note('source', 'My practice');
  const event = cancellation('event', session, archived.id);
  const previouslyRecorded = assigned('previously-linked', session.id, { sourceNoteId: source.id });
  const missing = assigned('hidden-resolved', session.id, { sourceNoteId: 'deleted-source' });
  const open = assigned('open', session.id, { status: 'open', listVisible: true, sourceNoteId: source.id });
  const unrelated = assigned('other', 'different-lesson', { sourceNoteId: source.id });
  const snapshot = { noteId: archived.id, questionId: previouslyRecorded.id, wording: 'Original wording', status: 'open' };
  const fromSource = { noteId: source.id, questionId: open.id, wording: 'Earlier source wording', status: 'resolved' };
  const { state } = setup(t, {
    appMeta: [{ id: marker }], lessons: [session], lessonNotes: [archived, source],
    cancellations: [event], coachQuestions: [previouslyRecorded, missing, open, unrelated],
    noteQuestionLinks: [snapshot, fromSource],
  });
  await seedIfNeeded();

  assert.deepEqual(state.cancellations.get(event.id), event);
  assert.deepEqual(state.lessonNotes.get(archived.id), archived);
  assert.equal(state.lessons.size, 1);
  assert.equal(state.lessonNotes.size, 2);
  assert.equal(state.noteQuestionLinks.size, 4);
  assert.deepEqual(state.noteQuestionLinks.get(String([archived.id, previouslyRecorded.id])), snapshot);
  assert.deepEqual(state.noteQuestionLinks.get(String([source.id, open.id])), fromSource);
  for (const q of [previouslyRecorded, missing, open]) {
    const { targetLessonId, ...expected } = q;
    if (q === missing) delete expected.sourceNoteId;
    assert.deepEqual(state.coachQuestions.get(q.id), expected);
    if (q !== previouslyRecorded) assert.deepEqual(state.noteQuestionLinks.get(String([archived.id, q.id])), {
      noteId: archived.id, questionId: q.id, wording: q.wording, status: q.status,
    });
  }
  assert.deepEqual(state.coachQuestions.get(unrelated.id), unrelated);
  const saved = structuredClone(state);
  await seedIfNeeded();
  assert.deepEqual(state, saved);
});

test('the repair creates an archive for resolved-only assignments and never recreates a deleted archive', async t => {
  const needsArchive = cancelledLesson('needs-archive');
  const deleted = cancelledLesson('deleted-archive');
  const empty = cancelledLesson('no-assignments');
  const newEvent = cancellation('create', needsArchive);
  const oldEvent = cancellation('deleted', deleted, 'removed-note');
  const emptyEvent = cancellation('empty', empty);
  const first = assigned('resolved-only', needsArchive.id);
  const second = assigned('already-deleted', deleted.id);
  const { state } = setup(t, {
    appMeta: [{ id: marker }], lessons: [needsArchive, deleted, empty],
    cancellations: [newEvent, oldEvent, emptyEvent], coachQuestions: [first, second],
  });
  await seedIfNeeded();
  const archiveId = state.cancellations.get(newEvent.id).archiveNoteId;
  assert.ok(archiveId);
  const archive = state.lessonNotes.get(archiveId);
  assert.equal(archive.kind, 'cancelled');
  assert.equal(archive.lessonId, needsArchive.id);
  assert.equal(archive.createdAt, newEvent.cancelledAt);
  assert.equal(archive.originalText, '');
  assert.deepEqual(state.cancellations.get(newEvent.id), { ...newEvent, archiveNoteId: archiveId });
  assert.deepEqual(state.cancellations.get(oldEvent.id), cancellation(oldEvent.id, deleted));
  assert.deepEqual(state.cancellations.get(emptyEvent.id), emptyEvent);
  assert.equal(state.lessonNotes.size, 1);
  assert.equal(state.noteQuestionLinks.size, 1);
  assert.deepEqual(state.noteQuestionLinks.get(String([archiveId, first.id])), {
    noteId: archiveId, questionId: first.id, wording: first.wording, status: first.status,
  });
  for (const q of [first, second]) assert.equal(state.coachQuestions.get(q.id).targetLessonId, undefined);
  const repaired = structuredClone(state);
  await seedIfNeeded();
  assert.deepEqual(state, repaired);
});

test('the repair leaves unmatched and ambiguous targets alone', async t => {
  const duplicate = cancelledLesson('duplicate');
  const active = lesson('scheduled');
  const changed = cancelledLesson('mismatched-session');
  const noEvent = cancelledLesson('no-event');
  const other = cancelledLesson('other');
  const orphan = cancelledLesson('orphan');
  const events = [
    cancellation('duplicate-a', duplicate), cancellation('duplicate-b', duplicate),
    cancellation('scheduled-event', active),
    { ...cancellation('mismatch', changed), sessionTime: '17:00' },
    cancellation('orphan-event', orphan),
  ];
  const questions = [duplicate, active, changed, noEvent, orphan, other].map(l => assigned('q-' + l.id, l.id));
  const { state } = setup(t, {
    appMeta: [{ id: marker }], lessons: [duplicate, active, changed, noEvent, other],
    cancellations: events, coachQuestions: questions,
  });
  await seedIfNeeded();
  assert.deepEqual([...state.cancellations.values()], events);
  assert.deepEqual([...state.coachQuestions.values()], questions);
  assert.equal(state.lessonNotes.size, 0);
  assert.equal(state.noteQuestionLinks.size, 0);
});

test('a failed archive repair preserves existing data and safely retries', async t => {
  const session = cancelledLesson('retry-cancelled');
  const event = cancellation('event', session);
  const q = assigned('q', session.id);
  const db = setup(t, {
    appMeta: [{ id: marker }], lessons: [session], cancellations: [event], coachQuestions: [q],
  });
  const saved = structuredClone(db.state);
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(seedIfNeeded(), /Write failed/);
  assert.deepEqual(db.state, saved);
  db.failWrite = '';
  await seedIfNeeded();
  assert.ok(db.state.cancellations.get(event.id).archiveNoteId);
  assert.equal(db.state.noteQuestionLinks.size, 1);
  assert.equal(db.state.coachQuestions.get(q.id).targetLessonId, undefined);
});
