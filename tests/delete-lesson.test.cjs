const test = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');

function setup(t) {
  const lesson = { id: 'a', date: '2026-11-20', time: '12:00', status: 'cancelled' };
  const note = (id, lessonId, kind = 'regular', originalText = id) => ({
    id, lessonId, kind, originalText, date: '2026-01-02', practiceTopics: '', coachReminders: '', topicIds: [], updatedAt: 10,
  });
  const question = (id, fields = {}) => ({ id, wording: id, listVisible: true, status: 'open', ...fields });
  const link = (noteId, questionId, fields = {}) => ({ noteId, questionId, wording: questionId, status: 'open', ...fields });
  const draft = (id, fields = {}) => ({ id, originalText: id, entryContext: '/notes', step: 'capture', ...fields });
  const db = database({
    lessons: [lesson, { ...lesson, id: 'b' }],
    lessonNotes: [note('regular', 'a'), note('written-archive', 'a', 'cancelled', 'Personal account'),
      note('empty-archive', 'a', 'cancelled', ''), note('question-only-archive', 'a', 'cancelled', ''),
      note('other-note', 'b'), note('standalone', '')],
    cancellations: [{ id: 'cancel-a', lessonId: 'a', sessionDate: '2026-11-19', archiveNoteId: 'written-archive' },
      { id: 'cancel-b', lessonId: 'b' }],
    coachQuestions: [question('keep', { sourceNoteId: 'regular', targetLessonId: 'a', answer: 'Use a backhand.' }),
      question('hidden', { sourceNoteId: 'empty-archive', targetLessonId: 'b', status: 'resolved', listVisible: false }),
      question('legacy-source', { sourceNoteId: 'written-archive' })],
    noteQuestionLinks: [link('regular', 'keep', { tiedToNote: true, answer: 'Use a backhand.' }),
      link('question-only-archive', 'keep', { tiedToNote: true }), link('written-archive', 'keep'),
      link('written-archive', 'legacy-source'), link('empty-archive', 'hidden'), link('standalone', 'keep', { tiedToNote: true })],
    workingState: [draft('active', { chosenLessonId: 'a', tieToLesson: true, entryContext: '/lessons/a?from=%2Frecords',
      chatComposer: 'unsent', chatsByLesson: { b: { chatComposer: 'b' } } }),
      draft('parked', { chosenLessonId: 'b', chatsByLesson: { a: { chatComposer: 'a' }, c: { chatComposer: 'c' } } }),
      draft('other', { newLesson: { coach: 'Morgan' }, entryContext: '/lessons/aa' })],
  });
  t.mock.method(require('idb'), 'openDB', async () => db);
  // Each case gets a fresh cached IndexedDB connection.
  for (const path of ['../src/lib/db', '../src/lib/delete-lesson']) {
    const file = require.resolve(path);
    delete require.cache[file];
    t.after(() => { delete require.cache[file]; });
  }
  return { db, deleteLesson: require('../src/lib/delete-lesson').deleteLesson, updateNote: require('../src/lib/db').updateNote };
}

test('deleting a lesson preserves written notes, deliberate question ties, and unrelated records', async t => {
  const { db, deleteLesson, updateNote } = setup(t);
  const before = structuredClone(db.state);
  await Promise.all([deleteLesson('a'), deleteLesson('a')]);
  assert.deepEqual([...db.state.lessons.values()], [before.lessons.get('b')]);
  assert.deepEqual([...db.state.cancellations.values()], [before.cancellations.get('cancel-b')]);
  assert.deepEqual(db.state.lessonNotes.get('regular'), { ...before.lessonNotes.get('regular'), date: '2026-11-20', lessonId: '' });
  assert.deepEqual(db.state.lessonNotes.get('written-archive'), { ...before.lessonNotes.get('written-archive'),
    date: '2026-11-19', lessonId: '', kind: 'regular' });
  assert.equal(db.state.lessonNotes.get('question-only-archive').kind, 'regular');
  assert.equal(db.state.lessonNotes.has('empty-archive'), false);
  for (const id of ['other-note', 'standalone']) assert.deepEqual(db.state.lessonNotes.get(id), before.lessonNotes.get(id));
  assert.deepEqual([...db.state.noteQuestionLinks.keys()].sort(),
    ['question-only-archive,keep', 'regular,keep', 'standalone,keep', 'written-archive,legacy-source']);
  const { targetLessonId, ...kept } = before.coachQuestions.get('keep');
  const { sourceNoteId, ...hidden } = before.coachQuestions.get('hidden');
  assert.deepEqual(db.state.coachQuestions.get('keep'), kept);
  assert.deepEqual(db.state.coachQuestions.get('hidden'), hidden);
  assert.deepEqual(db.state.workingState.get('active'), { id: 'active', originalText: 'active', entryContext: '/notes', step: 'capture',
    tieToLesson: false, selectedDay: '2026-11-20', chatComposer: 'unsent', chatsByLesson: { b: { chatComposer: 'b' } } });
  assert.deepEqual(db.state.workingState.get('parked').chatsByLesson, { c: { chatComposer: 'c' } });
  assert.deepEqual(db.state.workingState.get('other'), before.workingState.get('other'));
  // An editor opened before deletion can still save its text without restoring the deleted relationship.
  const saved = await updateNote({ ...before.lessonNotes.get('written-archive'), originalText: 'Edited after detachment.' }, 10);
  assert.deepEqual(db.state.lessonNotes.get('written-archive'), { ...before.lessonNotes.get('written-archive'),
    originalText: 'Edited after detachment.', lessonId: '', kind: 'regular', date: '2026-11-19', updatedAt: saved.updatedAt });
});

test('a write failure rolls back a single lesson deletion and allows a safe retry', async t => {
  const { db, deleteLesson } = setup(t);
  const before = structuredClone(db.state);
  await assert.rejects(deleteLesson(''), /Choose a lesson/);
  await deleteLesson('missing');
  assert.deepEqual(db.state, before);
  db.failWrite = 'workingState';
  await assert.rejects(deleteLesson('a'), /Write failed/);
  assert.deepEqual(db.state, before);
  db.failWrite = '';
  await deleteLesson('a');
  assert.ok(!db.state.lessons.has('a'));
});
