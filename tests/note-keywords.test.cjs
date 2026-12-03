const test = require('node:test');
const assert = require('node:assert/strict');
const { noteKeywordFilter, noteKeywordText } = require('../src/lib/note-keywords');

const entries = [
  { id: 'mixed', originalText: 'Backhand defence; I practised foot-work.',
    acceptedTranscript: 'Orchid 跨步', practiceTopics: 'Late recovery', coachReminders: 'Cobalt timing',
    aiSuggestions: ['Try a shorter swing.'], topicIds: ['internal-topic'] },
  { id: 'other', originalText: 'Practice my backhand and defense with my partner at the net.' },
  { id: 'width', originalText: '練習步伐，ＡＢＣ腳步？！ Ｆｏｏｔ　ｗｏｒｋ' },
  { id: 'empty' },
];
const saved = [{ wording: 'When did Quartz wobble?', answer: 'Keep the violet grip loose.' },
  { wording: 'Did Topaz help?' }];
const indexed = entries.map(note => [note.id, noteKeywordText(note, note.id === 'mixed' ? saved : [])]);
const results = query => {
  const matches = noteKeywordFilter(query);
  return indexed.filter(([, text]) => matches(text)).map(([id]) => id);
};

test('case-insensitive literals and substrings retain their original spelling', () => {
  assert.deepEqual(results('  ＢａｃＫＨＡＮＤ  '), ['mixed', 'other']);
  assert.deepEqual(results('ckhan'), ['mixed', 'other']);
  assert.deepEqual(results('defenc'), ['mixed']);
  assert.deepEqual(results('practis'), ['mixed']);
  assert.deepEqual(results('VIOLET grip'), ['mixed']);
  assert.deepEqual(results('internal-topic'), []);
});

test('all terms must occur in one note, in any order across note fields and saved questions or answers', () => {
  assert.deepEqual(results('topaz， violet; timing／RECOVERY\nOrchid + SHORTER, backhand'), ['mixed']);
  assert.deepEqual(results('  violet   backhand  '), ['mixed']);
  assert.deepEqual(results('net quartz'), []);
  assert.deepEqual(results('missing timing'), []);
});

test('common spellings and compound separators work from either side of the query', () => {
  for (const word of ['defence', 'defense', 'practise', 'practice']) {
    assert.deepEqual(results(word), ['mixed', 'other'], word);
  }
  for (const compound of ['footwork', 'foot work', 'foot-work', ' FOOT   WORK ']) {
    assert.deepEqual(results(compound), ['mixed', 'width'], compound);
  }
  assert.deepEqual(results('practiced'), ['mixed']);
  assert.equal(noteKeywordFilter('practising defense')(noteKeywordText({ originalText: 'practicing my defence' })), true);
});

test('full-width characters, Chinese substrings and mixed-language terms work across fields', () => {
  assert.deepEqual(results('ABC　步伐'), ['width']);
  assert.deepEqual(results('腳步，練習'), ['width']);
  assert.deepEqual(results('跨步　ＤＥＦＥＮＳＥ'), ['mixed']);
  assert.deepEqual(results('腳步 quartz'), []);
});

test('a punctuation-only query requires that literal sequence; blank input has no restriction', () => {
  assert.deepEqual(results('?'), ['mixed', 'width']);
  assert.deepEqual(results('?!'), ['width']);
  assert.deepEqual(results('#'), []);
  assert.deepEqual(results('　 \t'), entries.map(note => note.id));
});
