const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');

// None of these entries come from the app's sample journal. Unspecified tags
// are deliberately empty so the topic checks exercise the text index.
const entries = [
  ['low', 'My short serve skimmed the net tape.', { practiceTopics: 'Amber basket', coachReminders: 'Keep the release steady.' }],
  ['long', 'We practised long serves with the amber basket.'],
  ['steps', 'Without a shuttle, I worked on my foot work.', { coachReminders: 'Count the rhythm between steps.' }],
  ['low-zh', '把發短球壓低，讓球剛好過網。'],
  ['split-zh', '今天練了 split step，要看對手擊球的時間。'],
  ['water', 'We drank water beside the court.', { coachReminders: 'Copper flask.' }],
  ['defence', 'We practised doubles defence and stood side by side.', { aiSuggestions: ['Copper marker for the next session.'] }],
  ['hardware', 'I replaced a hard drive on my laptop after taking the airport shuttle.'],
  ['target', 'A ribbon marked the target.', { coachReminders: 'Short serve.' }],
  ['timing', 'Timed my feet to the hit.', { practiceTopics: 'Split step.' }],
  ['home', 'I practiced my footwork at home.', { aiSuggestions: ['Keep the steps even.'] }],
  ['tagged', 'Evening session with Kai.', { topicIds: ['topic-shortserve'] }],
  ['transcript', '', { acceptedTranscript: 'I used the handshake grip with the blue racket.' }],
  ['drive', 'I played a flat drive down the sideline.'],
  ['answer', 'Nothing to add about today.'],
  ['water-zh', '只帶了水壺到球館。'],
];

const topics = [
  ['topic-shortserve', ['low', 'low-zh', 'target', 'tagged']],
  ['topic-longserve', ['long']],
  ['topic-footwork-rhythm', ['steps', 'home']],
  ['topic-splitstep', ['split-zh', 'timing']],
  ['topic-doublesdefence', ['defence']],
  ['topic-drive', ['drive']],
];

const queries = [
  ['amber', ['low', 'long', 'answer']],
  ['basket amber', ['low', 'long']],
  ['  TAPE,   AMBER  ', ['low']],
  ['release tape', ['low']],
  ['long AMBER', ['long']],
  ['footwork', ['steps', 'home']],
  ['foot work', ['steps', 'home']],
  ['rhythm footwork', ['steps']],
  ['even HOME', ['home']],
  ['copper', ['water', 'defence']],
  ['marker defense', ['defence']],
  ['defence flask', []],
  ['water copper', ['water']],
  ['short ribbon', ['target']],
  ['blue grip', ['transcript']],
  ['lavender cone', ['answer']],
  ['laptop drive', ['hardware']],
  ['drive', ['hardware', 'drive']],
  ['　ＳＰＬＩＴ　', ['split-zh', 'timing']],
  ['時間 split', ['split-zh']],
  ['球館 水壺', ['water-zh']],
  ['kiwifruit', []],
  ['amber footwork', []],
  ['eVeNiNg', ['tagged']],
];

const id = suffix => 'search-test-' + suffix;

async function runJournalSearchCases(p) {
  // The smoke driver always creates a disposable browser profile. Limit the
  // Notes search to the test date so this check can also run by itself.
  const date = '2019-07-11';
  const notes = entries.map(([suffix, originalText, fields = {}], index) => ({
    id: id(suffix), date, kind: 'regular', lessonId: '', originalText,
    topicIds: [], coachReminders: '', practiceTopics: '', createdAt: index + 1, updatedAt: index + 1, ...fields,
  }));
  await p.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await p.go('/notes');
  await p.wait(() => !!document.querySelector('main a.note-row, main .empty-state'));
  await p.evaluate(async (rows, linkedId) => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('rally-note');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['lessonNotes', 'coachQuestions', 'noteQuestionLinks'], 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        for (const row of rows) tx.objectStore('lessonNotes').add(row);
        const question = { id: 'search-test-question', wording: 'Was the lavender mark high?', answer: 'Use the amber cone.',
          status: 'resolved', listVisible: true, createdAt: 1, updatedAt: 1 };
        tx.objectStore('coachQuestions').add(question);
        tx.objectStore('noteQuestionLinks').add({ noteId: linkedId, questionId: question.id,
          wording: question.wording, answer: question.answer, status: question.status, tiedToNote: true });
      };
    });
  }, notes, id('answer'));

  const sortedIds = list => list.map(id).sort();
  const failures = [];
  function compare(label, actual, expected) {
    const ids = sortedIds(expected);
    if (!isDeepStrictEqual(actual, ids)) failures.push({ label, expected: ids, actual });
  }
  const results = () => p.evaluate(() => [...document.querySelectorAll('main a.note-row')].map(a => a.pathname.split('/').pop()).sort());
  async function search(phrase, expected) {
    await p.field('#notes-search', phrase);
    await p.click('Search');
    await p.wait(() => document.activeElement?.getAttribute('aria-label') === 'Search results');
    compare('keyword ' + JSON.stringify(phrase) + ' at ' + await p.href(), await results(), expected);
  }
  const searchUrl = '/notes?date=' + date;
  await p.go(searchUrl);
  await p.wait(count => document.querySelectorAll('main a.note-row').length === count, notes.length);
  for (const [phrase, expected] of queries) await search(phrase, expected);

  for (const [topic, expected] of topics) {
    await p.go(searchUrl + '&topic=' + topic);
    await p.wait(() => !!document.querySelector('main a.note-row, main .empty-state'));
    compare('Notes ' + topic, await results(), expected);
    await p.go('/topics/' + topic);
    await p.wait(() => /\d+ source notes? for this topic/.test(document.querySelector('main')?.innerText));
    const sourceIds = await p.evaluate(() => [...document.querySelectorAll('main article a')]
      .map(a => a.pathname.split('/').pop()).filter(value => value.startsWith('search-test-')).sort());
    compare('Learning Topic ' + topic, sourceIds, expected);
  }

  const combined = [
    ['topic-shortserve', 'amber basket', ['low']], ['topic-shortserve', 'Kai', ['tagged']],
    ['topic-shortserve', '發短球', ['low-zh']], ['topic-longserve', 'basket', ['long']],
    ['topic-doublesdefence', 'COPPER', ['defence']], ['topic-drive', 'laptop', []],
    ['topic-footwork-rhythm', 'HOME', ['home']], ['topic-splitstep', 'rhythm', []],
  ];
  for (const [topic, phrase, expected] of combined) {
    await p.go(searchUrl + '&topic=' + topic);
    await p.wait(() => !!document.querySelector('main a.note-row, main .empty-state'));
    await search(phrase, expected);
  }
  assert.deepEqual(failures, [], 'Unexpected search results: ' + JSON.stringify(failures));
  console.log('PASS independent search corpus: ' + notes.length + ' notes, ' + queries.length +
    ' keyword queries, ' + topics.length * 2 + ' topic result sets, ' + combined.length + ' combined searches');
}

module.exports = { runJournalSearchCases };
