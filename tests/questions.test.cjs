const { test } = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');
const dbModule = require('../src/lib/db');
const { saveCoachQuestion, changeQuestion, undoQuestionChange, listQuestionsForNote, assignPendingQuestion,
  saveQuestionAnswer, getSavedAnswerLinks, getAnswerDestinations } = require('../src/lib/question-store');

const at = Date.parse('2026-11-17T18:00:00Z');
const lesson = id => ({ id, date: '2026-11-20', time: '10:00', timezone: 'America/Chicago',
  coach: 'Morgan', location: 'Court 2', status: 'scheduled', createdAt: 1, updatedAt: 1 });
const note = id => ({ id, lessonId: 'a', kind: 'regular', originalText: id, practiceTopics: '',
  coachReminders: '', topicIds: [], createdAt: 1, updatedAt: 1 });
const draft = { id: 'submission', sourceNoteId: 'origin', targetLessonId: 'a', wording: '  Who covers the net?  ' };

function setup(t) {
  const db = database({ lessons: [lesson('a'), lesson('b')], lessonNotes: [note('origin'), note('sibling'), note('archive')],
    coachQuestions: [], noteQuestionLinks: [] });
  t.mock.method(dbModule, 'getDB', async () => db);
  return db;
}

test('saving contextual questions is atomic, retry-safe and scoped to the exact source and target', async t => {
  const db = setup(t);
  const [first, retry] = await Promise.all([saveCoachQuestion(draft, at), saveCoachQuestion(draft, at)]);
  assert.equal(retry.id, first.id);
  assert.equal(first.wording, 'Who covers the net?');
  assert.equal(first.targetLessonId, 'a');
  assert.equal(db.state.noteQuestionLinks.get('origin,submission').wording, first.wording);
  await changeQuestion(first.id, 'resolved', at);
  const same = await saveCoachQuestion({ ...draft, id: 'other-attempt' }, at);
  assert.equal(same.id, first.id);
  assert.equal(same.status, 'resolved');
  await saveCoachQuestion({ ...draft, id: 'new-target', targetLessonId: 'b' }, at);
  await saveCoachQuestion({ ...draft, id: 'new-source', sourceNoteId: 'sibling' }, at);
  assert.equal(db.state.coachQuestions.size, 3);
  assert.deepEqual((await listQuestionsForNote('origin')).map(q => q.id).sort(), ['new-target', 'submission']);
  await assert.rejects(saveCoachQuestion({ ...draft, id: 'blank', wording: '  ' }, at), /Enter a question/);
  await assert.rejects(saveCoachQuestion({ ...draft, id: 'invalid-source', sourceNoteId: 'missing' }, at), /source note/);
  db.state.lessons.get('a').status = 'cancelled';
  await assert.rejects(saveCoachQuestion({ ...draft, id: 'invalid-target' }, at), /no longer upcoming/);
  assert.equal(db.state.coachQuestions.size, 3);
});

test('status changes sync every linked note and only removal offers Undo', async t => {
  const db = setup(t);
  const q = await saveCoachQuestion(draft, at);
  db.state.noteQuestionLinks.set('archive,submission', { noteId: 'archive', questionId: q.id, wording: q.wording, status: 'open' });
  assert.equal((await listQuestionsForNote('archive'))[0].id, q.id);
  assert.equal(await changeQuestion(q.id, 'resolved', at), null);
  const hidden = await changeQuestion(q.id, 'remove', at);
  assert.equal(hidden.message, 'Removed from list.');
  assert.equal((await listQuestionsForNote('archive')).length, 0);
  for (const scope of ['origin', 'archive']) {
    assert.deepEqual(db.state.noteQuestionLinks.get(scope + ',submission'), { noteId: scope, questionId: q.id, wording: q.wording, status: 'resolved' });
  }
  await saveCoachQuestion({ id: 'new', wording: 'Another question?' }, at);
  assert.equal(db.state.coachQuestions.get(q.id).listVisible, false);
  assert.equal(await undoQuestionChange(hidden, at), true);
  assert.equal(db.state.coachQuestions.get(q.id).status, 'resolved');
  assert.equal(await undoQuestionChange(hidden, at), false);
  assert.equal(await changeQuestion(q.id, 'open', at), null);
  assert.equal(db.state.coachQuestions.get(q.id).status, 'open');
  for (const scope of ['origin', 'archive']) assert.equal(db.state.noteQuestionLinks.get(scope + ',submission').status, 'open');
  const hiddenOpen = await changeQuestion(q.id, 'remove', at);
  assert.equal(hiddenOpen.message, 'Removed from list.');
  assert.equal(db.state.noteQuestionLinks.size, 2);
  assert.equal((await listQuestionsForNote()).find(v => v.id === 'new').sourceNoteId, undefined);
});

test('a legacy status token and a stale removal token cannot undo a later edit', async t => {
  const db = setup(t);
  await saveCoachQuestion({ id: 'personal', wording: 'How should I return?' }, at);
  db.state.coachQuestions.get('personal').statusRevision = 'legacy-status-revision';
  const legacy = { questionId: 'personal', revision: 'legacy-status-revision', field: 'status', previous: 'open', message: 'Moved to resolved.' };
  assert.equal(await changeQuestion('personal', 'resolved', at), null);
  assert.equal(await undoQuestionChange(legacy, at), false);
  assert.equal(db.state.coachQuestions.get('personal').status, 'resolved');
  const removed = await changeQuestion('personal', 'remove', at);
  assert.equal(removed.message, 'Removed from list.');
  assert.equal(await undoQuestionChange(removed, at), true);
  const removedAgain = await changeQuestion('personal', 'remove', at);
  assert.equal(await undoQuestionChange(removed, at), false);
  assert.equal(db.state.coachQuestions.get('personal').listVisible, false);
  assert.equal(await undoQuestionChange(removedAgain, at), true);
});

test('only an open, visible, unassigned question can be assigned to an upcoming booking', async t => {
  const db = setup(t);
  await saveCoachQuestion({ id: 'p', wording: 'Can I serve short?' }, at);
  await changeQuestion('p', 'resolved', at);
  await assert.rejects(assignPendingQuestion('p', 'a', at), /no longer available/);
  await changeQuestion('p', 'open', at);
  const hidden = await changeQuestion('p', 'remove', at);
  await assert.rejects(assignPendingQuestion('p', 'a', at), /no longer available/);
  await undoQuestionChange(hidden, at);
  await assert.rejects(assignPendingQuestion('p', 'a', at + 30 * 86400000), /no longer available/);
  await assignPendingQuestion('p', 'a', at);
  await assert.rejects(assignPendingQuestion('p', 'b', at), /no longer available/);
  assert.equal(db.state.coachQuestions.get('p').targetLessonId, 'a');
  assert.equal(db.state.coachQuestions.get('p').sourceNoteId, undefined);
});

test('failed source association rolls back the question so the same form can retry safely', async t => {
  const db = setup(t);
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(saveCoachQuestion(draft, at), /Write failed/);
  assert.equal(db.state.coachQuestions.size, 0);
  db.failWrite = '';
  await saveCoachQuestion(draft, at);
  assert.equal(db.state.coachQuestions.size, 1);
  assert.equal(db.state.noteQuestionLinks.size, 1);
});

test('an answer stays on its resolved question until the user chooses an exact lesson note', async t => {
  const db = setup(t);
  await saveCoachQuestion(draft, at);
  await assert.rejects(saveQuestionAnswer('submission', 'Move forward.'), /no longer in Resolved/);
  await changeQuestion('submission', 'resolved', at);
  await assert.rejects(saveQuestionAnswer('submission', '  '), /Enter the coach/);
  await saveQuestionAnswer('submission', '  Move forward.  ');
  assert.equal((await listQuestionsForNote())[0].answer, 'Move forward.');
  assert.deepEqual(await getSavedAnswerLinks(), []);
  await assert.rejects(saveQuestionAnswer('submission', 'Wrong target', { lessonId: 'a' }), /choose one/);
  await assert.rejects(saveQuestionAnswer('submission', 'Wrong target', { lessonId: 'b', noteId: 'sibling' }), /no longer available/);
  assert.equal(db.state.coachQuestions.get('submission').answer, 'Move forward.');
  const target = { lessonId: 'a', noteId: 'sibling' };
  await saveQuestionAnswer('submission', 'Move forward.', target);
  await saveQuestionAnswer('submission', 'Step toward the net.', target);
  const linked = await getSavedAnswerLinks('sibling');
  assert.deepEqual(linked, [{ noteId: 'sibling', questionId: 'submission', wording: 'Who covers the net?',
    answer: 'Step toward the net.', status: 'resolved' }]);
  assert.deepEqual(await getSavedAnswerLinks('origin'), []);
  assert.deepEqual((await listQuestionsForNote('sibling'))[0].ties.map(tie => tie.noteId), ['sibling']);
  assert.equal(db.state.lessonNotes.get('sibling').originalText, 'sibling');
  const removal = await changeQuestion('submission', 'remove', at);
  assert.equal(removal.message, 'Removed from list. The answer is saved in your notes.');
  assert.deepEqual(await getSavedAnswerLinks('sibling'), linked);
  assert.equal(await undoQuestionChange(removal, at), true);
});

test('tying to a lesson without a note creates a single searchable note atomically across retries', async t => {
  const db = setup(t);
  await saveCoachQuestion(draft, at);
  await changeQuestion('submission', 'resolved', at);
  const save = () => saveQuestionAnswer('submission', 'Hold the backhand grip.', { lessonId: 'b' });
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(save(), /Write failed/);
  assert.equal(db.state.lessonNotes.size, 3);
  assert.equal(db.state.coachQuestions.get('submission').answer, undefined);
  db.failWrite = '';
  await Promise.all([save(), save()]);
  assert.equal(db.state.lessonNotes.size, 4);
  const [tie] = await getSavedAnswerLinks();
  assert.equal(db.state.lessonNotes.get(tie.noteId).lessonId, 'b');
  assert.equal((await getAnswerDestinations()).notes.find(note => note.id === tie.noteId).label, draft.wording.trim());
  await saveQuestionAnswer('submission', 'Move your thumb.');
  assert.equal((await getSavedAnswerLinks())[0].answer, 'Move your thumb.');
  await saveQuestionAnswer('submission', 'Move your thumb.', { lessonId: 'a', noteId: 'origin' });
  await saveCoachQuestion({ ...draft, id: 'duplicate' }, at);
  assert.equal((await getSavedAnswerLinks('origin'))[0].answer, 'Move your thumb.');
  await saveQuestionAnswer('submission', 'Use a relaxed grip.');
  assert.deepEqual((await getSavedAnswerLinks()).map(link => link.answer), ['Use a relaxed grip.', 'Use a relaxed grip.']);
  db.state.lessons.get('b').status = 'cancelled';
  assert.deepEqual((await getAnswerDestinations()).lessons.map(lesson => lesson.id), ['a']);
  await assert.rejects(save(), /lesson is no longer available/);
});
