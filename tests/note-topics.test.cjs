const test = require('node:test');
const assert = require('node:assert/strict');
const { inferredNoteTopicIds, noteMatchesTopic, noteTopicIds, relatedCards, reviewedTeachingCards, topicIdsForText } = require('../src/lib/knowledge');

const neutral = { kind: 'regular', originalText: 'Today’s journal.', practiceTopics: '', coachReminders: '', topicIds: [] };

test('complete reviewed card titles and aliases index their topic even when they name two strokes', () => {
  for (const card of reviewedTeachingCards) {
    for (const label of [card.title, ...card.aliases]) assert.ok(topicIdsForText(label).includes(card.id), label);
  }
});

test('general footwork notes are indexed under the broad journal topic and rhythm without inventing a drill', () => {
  for (const originalText of ['At home I practiced foot work, switching feet every few steps.',
    'I practiced my footwork at home.', '我在家練步法，每走幾步就快速換腳。', '我練 foot work，每隔三步換腳。']) {
    assert.deepEqual(new Set(inferredNoteTopicIds({ ...neutral, originalText, aiSuggestions: ['Keep the steps even.'] })),
      new Set(['topic-footwork', 'topic-footwork-rhythm']), originalText);
  }
  const journal = { ...neutral, originalText: 'I learned drop and net and foot work. They jumped and switched legs every few steps.' };
  assert.deepEqual(new Set(inferredNoteTopicIds(journal)), new Set(['topic-dropshot','topic-netshot','topic-footwork','topic-footwork-rhythm']));
  assert.deepEqual(inferredNoteTopicIds({ ...neutral, originalText: 'I worked on a split step timed to my opponent hitting.' }), ['topic-splitstep']);
  assert.deepEqual(inferredNoteTopicIds({ ...neutral, originalText: '我在家洗碗，左右腳輪流踩地。' }), []);
});

test('the journal indexes the shots practised and the player performing them', () => {
  for (const [originalText, expected] of [
    ['I worked on my short serve and backhand lift.', ['topic-shortserve','topic-backhand-lift']],
    ['Short serve return', ['topic-servereturn']],
    ['I practiced receiving the short serve from my partner.', ['topic-servereturn']],
    ['今天只練發長球。', ['topic-longserve']],
    ['今天只練發短球。', ['topic-shortserve']],
    ['我今天練發短球和發長球。', ['topic-shortserve','topic-longserve']],
    ['反手在網前做 lift，怎麼把低球送到對方底線？', ['topic-backhand-lift']],
    ['我反手從後場打高遠球到對手底線，不是網前挑球。', ['topic-backhand-clear']],
    ['對方從後場殺球，我練習反手擋回去。', ['topic-backhand-smash-defence']],
  ]) {
    assert.deepEqual(new Set(inferredNoteTopicIds({ ...neutral, originalText })), new Set(expected), originalText);
  }
});

test('off-court shuttle and storage terms do not hide a badminton stroke elsewhere in the note', () => {
  for (const originalText of ['After the airport shuttle ride, I practised my short serve.',
    'I practised my short serve. My computer needed a new hard drive.']) {
    assert.deepEqual(inferredNoteTopicIds({ ...neutral, originalText }), ['topic-shortserve']);
    assert.deepEqual(relatedCards(originalText).map(card => card.id), ['topic-shortserve']);
  }
  for (const originalText of ['How do I replace the hard drive in my laptop?', 'I took the airport shuttle bus.']) {
    assert.deepEqual(inferredNoteTopicIds({ ...neutral, originalText }), []);
    assert.deepEqual(relatedCards(originalText), []);
  }
  assert.ok(inferredNoteTopicIds({ ...neutral, originalText: 'My computer needed a hard drive. I hit a flat drive across the net.' }).includes('topic-drive'));
});

test('notes with explicit, incomplete or missing topic IDs can be found under their current topics', () => {
  const fixture = [
    { ...neutral, id: 'tagged', topicIds: ['topic-doublesdefence'] },
    { ...neutral, id: 'legacy', topicIds: undefined, originalText: 'We practised doubles defence against the smash.' },
    { ...neutral, id: 'practice', practiceTopics: 'Doubles defence against a smash.' },
    { ...neutral, id: 'tagged-archive', kind: 'cancelled', topicIds: ['topic-doublesdefence'] },
    { ...neutral, id: 'untagged-archive', kind: 'cancelled', originalText: 'Cancelled doubles defence lesson.' },
    { ...neutral, id: 'unrelated', originalText: 'Practised my short serve.' },
  ];
  assert.deepEqual(fixture.filter(note => noteMatchesTopic(note, 'topic-doublesdefence')).map(note => note.id),
    ['tagged', 'legacy', 'practice', 'tagged-archive']);

  const partial = { ...neutral, topicIds: ['topic-doublesdefence'],
    originalText: 'I lifted from the net and stayed up front. My coach asked me to move back beside my partner.',
    practiceTopics: 'Switching to defence after a lift' };
  assert.ok(noteMatchesTopic(partial, 'topic-lift'));
  assert.equal(noteTopicIds(partial).filter(id => id === 'topic-doublesdefence').length, 1);
});

test('topic indexing after edits includes retained advice and reads the visible transcript on older notes', () => {
  const edited = { ...neutral, originalText: 'Updated wording.', topicIds: ['topic-lift'],
    aiSuggestions: ['Practise your short serve.'] };
  const current = inferredNoteTopicIds(edited);
  assert.ok(current.includes('topic-shortserve'));
  assert.ok(!current.includes('topic-lift'));
  assert.ok(noteMatchesTopic({ ...edited, topicIds: current }, 'topic-shortserve'));
  assert.ok(noteMatchesTopic({ ...neutral, coachReminders: 'Keep the short serve low.' }, 'topic-shortserve'));
  assert.ok(noteMatchesTopic({ ...neutral, originalText: '', acceptedTranscript: 'I worked on my short serve.' }, 'topic-shortserve'));
  assert.ok(!noteMatchesTopic({ ...neutral, acceptedTranscript: 'I worked on my short serve.' }, 'topic-shortserve'));
});
