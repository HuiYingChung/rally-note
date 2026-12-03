const test = require('node:test');
const assert = require('node:assert/strict');
const idb = require('idb');

const at = new Date('2026-11-18T18:00:00Z');
const lesson = {
  id: 'a', date: '2026-11-20', time: '10:00', timezone: 'America/Chicago', status: 'scheduled',
  coach: 'Morgan', location: 'Court 1', createdAt: 1, updatedAt: 1,
};
const note = (id, lessonId) => ({
  id, lessonId, kind: 'regular', originalText: id, practiceTopics: '', coachReminders: '',
  topicIds: [], createdAt: 1, updatedAt: 1,
});
const question = (id, status, listVisible, targetLessonId, sourceNoteId) => ({
  id, wording: 'Question ' + id, status, listVisible, targetLessonId, sourceNoteId, createdAt: 1, updatedAt: 1,
});

const { database } = require('./memory-database.cjs');

function setup(t, assigned = []) {
  const db = database({
    lessons: [lesson], lessonNotes: [note('source', 'past'), note('sibling', 'past')],
    coachQuestions: assigned, noteQuestionLinks: assigned.filter(q => q.sourceNoteId).map(q => ({
      noteId: q.sourceNoteId, questionId: q.id, wording: q.wording, status: q.status,
    })), cancellations: [],
  });
  const open = t.mock.method(idb, 'openDB', async () => db);
  delete require.cache[require.resolve('../src/lib/db')];
  return { db, open, api: require('../src/lib/db') };
}

test('simultaneous cancellation captures assigned questions once and preserves their source and status', async t => {
  const assigned = [question('open', 'open', true, 'a', 'source'), question('resolved', 'resolved', false, 'a', 'source')];
  const other = question('other', 'open', true, 'b', undefined);
  const { db, api } = setup(t, [...assigned, other]);
  const [event, retried] = await Promise.all([api.cancelLesson('a', 'Scheduling conflict', at), api.cancelLesson('a', '', at)]);
  assert.deepEqual(retried, event);
  assert.equal(event.reason, 'Scheduling conflict');
  assert.deepEqual([event.sessionDate, event.sessionTime], [lesson.date, lesson.time]);
  assert.equal(db.state.cancellations.size, 1);
  assert.equal(db.state.lessons.get('a').status, 'cancelled');
  assert.equal(db.state.lessonNotes.get(event.archiveNoteId).kind, 'cancelled');
  assert.equal(db.state.lessonNotes.get(event.archiveNoteId).originalText, '');
  for (const q of assigned) {
    const link = db.state.noteQuestionLinks.get(String([event.archiveNoteId, q.id]));
    assert.equal(link.wording, q.wording);
    assert.equal(link.status, q.status);
    assert.equal(db.state.coachQuestions.get(q.id).listVisible, q.listVisible);
    assert.equal(db.state.coachQuestions.get(q.id).targetLessonId, undefined);
    assert.equal(link.statusAtCancellation, q.status);
    const { statusAtCancellation, ...snapshot } = link;
    assert.deepEqual(db.state.noteQuestionLinks.get(String(['source', q.id])), { ...snapshot, noteId: 'source' });
  }
  assert.deepEqual(db.state.coachQuestions.get('other'), other);
  await api.deleteNote(event.archiveNoteId);
  assert.equal((await api.cancelLesson('a', '', at)).archiveNoteId, undefined);
  assert.equal(db.state.cancellations.get(event.id).sessionTime, lesson.time);
  assert.equal(db.state.lessonNotes.size, 2);
  assert.equal(db.state.noteQuestionLinks.size, 2);
  await api.deleteNote('source');
  assert.equal(db.state.coachQuestions.get('open').sourceNoteId, undefined);
  assert.equal(db.state.coachQuestions.get('resolved').listVisible, false);
  assert.equal(db.state.noteQuestionLinks.size, 0);
  assert.ok(db.state.lessonNotes.has('sibling'));
  await assert.rejects(api.updateNote(note('source', 'past')), /deleted/);
});

test('a rescheduled lesson requires a new confirmation, and the archive keeps its status at cancellation', async t => {
  const q = question('planned', 'open', true, 'a');
  const { db, api } = setup(t, [q]);
  const changed = { ...lesson, date: '2026-11-25', updatedAt: 2 };
  db.state.lessons.set(lesson.id, changed);
  await assert.rejects(api.cancelLesson(lesson.id, '', at, lesson.updatedAt), error =>
    error instanceof api.LessonCancellationConflict && error.latest.date === changed.date);
  assert.equal(db.state.cancellations.size, 0);
  assert.equal(db.state.coachQuestions.get(q.id).targetLessonId, lesson.id);
  const event = await api.cancelLesson(lesson.id, '', at, changed.updatedAt);
  assert.equal(event.sessionDate, changed.date);
  await api.updateQuestionStatus(q.id, 'resolved');
  const link = db.state.noteQuestionLinks.get(String([event.archiveNoteId, q.id]));
  assert.equal(link.wording, q.wording);
  assert.equal(link.statusAtCancellation, 'open');
  assert.equal(link.status, 'resolved');
  assert.deepEqual(await api.cancelLesson(lesson.id, '', at, changed.updatedAt), event);
});

test('stale note edits preserve the saved text and replacing a legacy transcript removes its old search terms', async t => {
  const { db, api } = setup(t);
  const original = { ...note('legacy', ''), originalText: '', acceptedTranscript: 'Amber shuttle' };
  db.state.lessonNotes.set(original.id, original);
  const { noteKeywordFilter, noteKeywordText } = require('../src/lib/note-keywords');
  const matchesOld = noteKeywordFilter('amber');
  assert.ok(matchesOld(noteKeywordText(original)));
  const saved = await api.updateNote({ ...original, originalText: 'New backhand note' }, original.updatedAt);
  assert.ok(saved.updatedAt > original.updatedAt);
  assert.equal(saved.acceptedTranscript, undefined);
  assert.equal(matchesOld(noteKeywordText(saved)), false);
  await assert.rejects(api.updateNote({ ...original, coachReminders: 'Keep moving' }, original.updatedAt),
    error => error instanceof api.NoteEditConflict && error.latest.originalText === 'New backhand note');
  assert.deepEqual(db.state.lessonNotes.get(original.id), saved);
  const reviewed = await api.updateNote({ ...saved, coachReminders: 'Keep moving' }, saved.updatedAt);
  assert.equal(reviewed.originalText, 'New backhand note');
  assert.ok(reviewed.updatedAt > saved.updatedAt);
});

test('a session with no questions still has cancellation history; started and missing sessions reject', async t => {
  const { db, api } = setup(t);
  await assert.rejects(api.cancelLesson('a', '', new Date('2026-11-20T16:00:00Z')), /scheduled/);
  await assert.rejects(api.cancelLesson('missing', '', at), /not found/);
  assert.equal(db.state.cancellations.size, 0);
  const event = await api.cancelLesson('a', '', at);
  assert.equal(event.archiveNoteId, undefined);
  assert.equal(db.state.lessonNotes.size, 2);
});

test('a failed archive write rolls back the status, event, snapshots and assignments; retry succeeds', async t => {
  const { db, api } = setup(t, [question('q', 'open', true, 'a', 'source')]);
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(api.cancelLesson('a', '', at), /Write failed/);
  assert.equal(db.state.lessons.get('a').status, 'scheduled');
  assert.equal(db.state.cancellations.size, 0);
  assert.equal(db.state.lessonNotes.size, 2);
  assert.equal(db.state.coachQuestions.get('q').targetLessonId, 'a');
  db.failWrite = '';
  assert.ok((await api.cancelLesson('a', '', at)).archiveNoteId);
});

test('an interrupted legacy cancellation preserves archive edits and its original session snapshot', async t => {
  const { db, api } = setup(t, [question('q', 'resolved', false, 'a', 'source')]);
  const prior = {
    id: 'old-event', lessonId: 'a', cancelledAt: at.getTime() - 1000, sessionDate: '2026-11-19',
    sessionTime: '18:00', archiveNoteId: 'old-note', reason: 'Prior reason',
  };
  db.state.cancellations.set(prior.id, prior);
  db.state.lessonNotes.set('old-note', { ...note('old-note', 'a'), kind: 'cancelled', originalText: 'Personal edits' });
  assert.deepEqual(await api.cancelLesson('a', 'New reason', at), prior);
  assert.equal(db.state.lessonNotes.get('old-note').originalText, 'Personal edits');
  assert.equal(db.state.coachQuestions.get('q').targetLessonId, undefined);
  assert.equal(db.state.noteQuestionLinks.get('old-note,q').status, 'resolved');
});

test('opening IndexedDB again after an initial open failure is recoverable', async t => {
  const { db, api, open } = setup(t);
  open.mock.mockImplementationOnce(async () => { throw Error('Could not open'); });
  await assert.rejects(api.getDB(), /Could not open/);
  assert.equal(await api.getDB(), db);
});
