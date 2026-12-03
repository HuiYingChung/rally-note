const { test } = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');
const dbModule = require('../src/lib/db');
const { saveCoachQuestion, changeQuestion, undoQuestionChange, listQuestionsForNote, assignPendingQuestion,
  saveQuestionAnswer, getSavedAnswerLinks, getAnswerDestinations, answerPreviews } = require('../src/lib/question-store');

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

test('questions keep their Chicago creation date and newest-first order after later updates', async t => {
  setup(t);
  const older = Date.parse('2026-11-19T05:58:00Z');
  const newer = older + 60000;
  await saveCoachQuestion({ id: 'z-personal', wording: 'Where should I stand?' }, newer);
  await saveCoachQuestion({ id: 'a-from-note', wording: 'How should I land?', sourceNoteId: 'origin' }, older);
  await saveQuestionAnswer('a-from-note', 'Stay balanced.', undefined, Date.parse('2026-11-21T15:00:00Z'));

  const rows = await listQuestionsForNote();
  assert.deepEqual(rows.map(q => [q.id, q.askedDate]), [
    ['z-personal', '2026-11-18'], ['a-from-note', '2026-11-18'],
  ]);
});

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

test('answering an open question preserves its status and ties across resolution and reopening', async t => {
  const db = setup(t);
  await saveCoachQuestion(draft, at);
  await assert.rejects(saveQuestionAnswer('submission', '  '), /Enter the coach/);
  await saveQuestionAnswer('submission', '  Move forward.  ');
  assert.equal((await listQuestionsForNote())[0].answer, 'Move forward.');
  assert.equal((await listQuestionsForNote())[0].status, 'open');
  assert.deepEqual(await getSavedAnswerLinks(), []);
  await assert.rejects(saveQuestionAnswer('submission', 'Wrong target', { lessonId: 'a' }), /choose one/);
  await assert.rejects(saveQuestionAnswer('submission', 'Wrong target', { lessonId: 'b', noteId: 'sibling' }), /no longer available/);
  assert.equal(db.state.coachQuestions.get('submission').answer, 'Move forward.');
  const target = { lessonId: 'a', noteId: 'sibling' };
  await saveQuestionAnswer('submission', 'Move forward.', target);
  assert.equal((await getSavedAnswerLinks('sibling'))[0].status, 'open');
  await changeQuestion('submission', 'resolved', at);
  await saveQuestionAnswer('submission', 'Step toward the net.', target);
  const linked = await getSavedAnswerLinks('sibling');
  assert.deepEqual(linked, [{ noteId: 'sibling', questionId: 'submission', wording: 'Who covers the net?',
    answer: 'Step toward the net.', status: 'resolved', tiedToNote: true }]);
  assert.deepEqual(await getSavedAnswerLinks('origin'), []);
  assert.deepEqual((await listQuestionsForNote('sibling'))[0].ties.map(tie => tie.noteId), ['sibling']);
  assert.equal(db.state.lessonNotes.get('sibling').originalText, 'sibling');
  await changeQuestion('submission', 'open', at);
  const reopened = [{ ...linked[0], status: 'open' }];
  assert.deepEqual(await getSavedAnswerLinks('sibling'), reopened);
  const removal = await changeQuestion('submission', 'remove', at);
  assert.equal(removal.message, 'Removed from list. The question is saved in your notes.');
  await assert.rejects(saveQuestionAnswer('submission', 'Stale edit', target), /no longer in My Questions/);
  assert.deepEqual(await getSavedAnswerLinks('sibling'), reopened);
  assert.equal(await undoQuestionChange(removal, at), true);
});

test('an unanswered tie creates one note and exposes only deliberately saved questions', async t => {
  const db = setup(t);
  await saveCoachQuestion(draft, at);
  const tie = () => saveQuestionAnswer(draft.id, '  ', { lessonId: 'b' });
  await Promise.all([tie(), tie()]);
  const [link] = await getSavedAnswerLinks();
  assert.equal(db.state.lessonNotes.size, 4);
  assert.deepEqual(db.state.lessonNotes.get(link.noteId).lessonId, 'b');
  assert.deepEqual(link, { noteId: link.noteId, questionId: draft.id, wording: draft.wording.trim(),
    status: 'open', tiedToNote: true });
  assert.equal(answerPreviews([...db.state.noteQuestionLinks.values()]).get(link.noteId), draft.wording.trim());
  assert.ok(!answerPreviews([...db.state.noteQuestionLinks.values()]).has('origin'));
  assert.deepEqual(await getSavedAnswerLinks('origin'), []);
  assert.equal((await getAnswerDestinations()).notes.find(n => n.id === link.noteId).label, draft.wording.trim());
  const [q] = await listQuestionsForNote();
  assert.equal(q.answer, undefined);
  assert.deepEqual(q.ties.map(t => t.noteId), [link.noteId]);
  const hidden = await changeQuestion(draft.id, 'remove', at);
  assert.match(hidden.message, /question is saved in your notes/);
  assert.deepEqual(await getSavedAnswerLinks(), [link]);
  await undoQuestionChange(hidden, at);
  await changeQuestion(draft.id, 'resolved', at);
  await saveQuestionAnswer(draft.id, 'Keep the racket up.');
  assert.deepEqual(await getSavedAnswerLinks(link.noteId), [{ ...link, status: 'resolved', answer: 'Keep the racket up.' }]);
  assert.deepEqual(await getSavedAnswerLinks('origin'), []);
  // A user can also explicitly save to the note where the question originally came from.
  await saveQuestionAnswer(draft.id, '', { lessonId: 'a', noteId: 'origin' });
  assert.equal((await getSavedAnswerLinks('origin'))[0].answer, 'Keep the racket up.');
  assert.equal((await listQuestionsForNote())[0].answer, 'Keep the racket up.');
  await assert.rejects(saveQuestionAnswer(draft.id, ' '), /Enter the coach/);
});

test('preexisting answered ties remain visible and sync beside a newly added tie', async t => {
  const db = setup(t);
  const q = await saveCoachQuestion(draft, at);
  const answer = 'Use the side line.';
  db.state.coachQuestions.get(q.id).answer = answer;
  db.state.noteQuestionLinks.set('sibling,submission', {
    noteId: 'sibling', questionId: q.id, wording: q.wording, status: q.status, answer,
  });
  assert.deepEqual((await listQuestionsForNote())[0].ties.map(tie => tie.noteId), ['sibling']);
  assert.equal(answerPreviews(await getSavedAnswerLinks()).get('sibling'), q.wording);
  await saveQuestionAnswer(q.id, ' ', { lessonId: 'b' });
  assert.deepEqual((await getSavedAnswerLinks()).map(link => link.answer), [answer, answer]);
  await saveQuestionAnswer(q.id, 'Step across.');
  assert.deepEqual((await getSavedAnswerLinks()).map(link => link.answer), ['Step across.', 'Step across.']);
  assert.deepEqual(await getSavedAnswerLinks('origin'), []);
});

test('tying to a lesson without a note creates a single searchable note atomically across retries', async t => {
  const db = setup(t);
  await saveCoachQuestion(draft, at);
  const save = () => saveQuestionAnswer('submission', 'Hold the backhand grip.', { lessonId: 'b' });
  db.failWrite = 'noteQuestionLinks';
  await assert.rejects(save(), /Write failed/);
  assert.equal(db.state.lessonNotes.size, 3);
  assert.equal(db.state.coachQuestions.get('submission').answer, undefined);
  db.failWrite = '';
  await Promise.all([save(), save()]);
  assert.equal(db.state.lessonNotes.size, 4);
  const [tie] = await getSavedAnswerLinks();
  assert.equal(tie.status, 'open');
  assert.equal(tie.answer, 'Hold the backhand grip.');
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
