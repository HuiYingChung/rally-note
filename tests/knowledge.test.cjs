const test = require('node:test');
const assert = require('node:assert/strict');
const { learningTopics, reviewedTeachingCards, topicIdsForText, supportingNotes } = require('../src/lib/knowledge');
const related = require('../src/app/api/knowledge/related/route');
const check = require('../src/app/api/knowledge/check/route');
const brief = require('../src/app/api/lessons/brief/route');
const suggest = require('../src/app/api/questions/suggest/route');

const post = async (handler, payload) => {
  const response = await handler.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(payload) }));
  return { status: response.status, ...await response.json() };
};

test('topics index both types of learner notes and the expanded corpus covers both topics', async () => {
  const short = 'Practised my low serve.';
  assert.deepEqual(topicIdsForText(short), ['topic-shortserve']);
  assert.deepEqual(topicIdsForText('I practiced side-by-side positioning and my low serve.'), ['topic-doublesdefence', 'topic-shortserve']);
  // learningTopics and reviewedTeachingCards have been expanded in Phase 3
  assert.ok(learningTopics.length >= 2, 'at least 2 learning topics');
  assert.ok(reviewedTeachingCards.length >= 62, `expected ≥62 cards, got ${reviewedTeachingCards.length}`);
  // Short-serve text matches short-serve card, doubles defence text matches that card
  const shortResult = await post(related, { text: short, topicIds: ['topic-shortserve'] });
  assert.equal(shortResult.status, 200);
  assert.equal(shortResult.outcome, 'match'); // short serve card now exists
  assert.ok(shortResult.cardId === 'topic-shortserve');
  const result = await post(related, { text: 'My coach asked me to move back beside my partner.' });
  assert.equal(result.outcome, 'match');
  assert.equal(result.citations[0].sourceUrl, 'https://open.online.uga.edu/badminton/chapter/strategies/');
  assert.equal(result.citations[0].licenseUrl, 'https://creativecommons.org/licenses/by/4.0/');
  assert.ok(result.citations[0].adaptationNote);
  assert.ok(result.furtherReadingUrl.endsWith('#page=106'));
  // A completely unrepresented topic still returns no_match
  const unmatched = await post(related, { text: 'I practiced diving saves on the floor', topicIds: [] });
  assert.equal(unmatched.status, 200);
  assert.equal(unmatched.outcome, 'no_match');
});

test('source check answers the precise supported question and abstains on nearby claims', async () => {
  const supported = await post(check, {question: 'What formation does the source recommend when defending in doubles?'});
  assert.equal(supported.outcome, 'supported');
  assert.equal(supported.citations[0].section, 'Doubles');
  const suggested = await post(suggest, {text: 'Doubles defence.'});
  assert.equal(suggested.suggestion, 'After I lift cross-court, how do we decide who covers the middle?');
  for (const question of [suggested.suggestion, 'How long should I drill the defensive formation?',
    'What formation should we use when defending in doubles and who covers the middle?', 'Is side by side safe after my ankle injury?']) {
    assert.deepEqual(await post(check, {question}), {status: 200, outcome: 'insufficient_evidence'});
  }
});

test('brief cites existing original notes, including the short-serve-only and empty branches', async () => {
  const targetDate = '2026-11-20';
  const inputs = [{id:'n13',text:'I lifted from the net and stayed up front. My coach asked me to move back beside my partner.'},
    {id:'n06',text:'In the doubles drill, I kept drifting behind my partner. We practised standing side by side.'},
    {id:'n30',text:'I practised my short serve.'}];
  const doubles = await post(brief, {targetDate, noteExcerpts: inputs});
  assert.deepEqual(doubles.sourceNoteIds, ['n13', 'n06']);
  const onlyServe = await post(brief, {targetDate, noteExcerpts: inputs.slice(2)});
  assert.deepEqual(onlyServe.sourceNoteIds, ['n30']);
  assert.match(onlyServe.focus, /short serve/);
  assert.doesNotMatch(onlyServe.focus, /doubles/i);
  const empty = await post(brief, {targetDate, noteExcerpts: []});
  assert.deepEqual(empty.sourceNoteIds, []);
  assert.deepEqual((await post(brief, {targetDate, noteExcerpts: [inputs[0], inputs[0]]})).status, 400);
});

test('brief chooses regular earlier notes for the requested topic and stable booking', () => {
  const target = {id:'upcoming',date:'2026-11-20',time:'10:00',timezone:'America/Chicago',status:'scheduled',planNotes:'Short serve'};
  const lesson = (id,date,status='completed') => ({...target, id, date, status});
  const lessons = [target, lesson('old','2026-10-30'), lesson('future','2026-11-22','scheduled'), lesson('between','2026-11-19','scheduled'), lesson('cancel','2026-11-13','cancelled')];
  const note = (id,lessonId,body,kind='regular') => ({id,lessonId,kind,originalText:body,practiceTopics:'',topicIds:[],createdAt:0});
  const notes = [note('serve','old','My short serves were low.'),note('doubles','old','Doubles defence.'),
    note('new','future','Short serve.'),note('not-yet','between','Short serve.'),note('cancelled','cancel','Short serve.'),note('archive','old','Short serve.','cancelled')];
  assert.deepEqual(supportingNotes(target,lessons,notes,new Date('2026-11-18T18:00:00Z')).map(x=>x.note.id), ['serve']);
});

test('invalid knowledge and brief inputs are client errors; a service failure is not a no-match', async () => {
  for (const [handler, body] of [[check, {question:42}], [check,{question:' '}], [related,{text:'Practice',topicIds:[null]}],
    [suggest,{}], [brief,{targetDate:'2026-02-30',noteExcerpts:[]}], [brief,{targetDate:'2026-11-20',noteExcerpts:[{id:'1',text:' '}]}]]) {
    const data = await post(handler,body);
    assert.equal(data.status,400);
    assert.equal(data.error.code,'INVALID_INPUT');
  }
  const before = process.env.APP_AI_MODE;
  try {
    process.env.APP_AI_MODE = 'live';
    const unavailable = await post(check,{question:'What is the defensive formation for doubles?'});
    assert.equal(unavailable.status,503);
    assert.equal(unavailable.error.code,'NOT_CONFIGURED');
    assert.equal(unavailable.outcome,undefined);
  } finally {
    if (before === undefined) delete process.env.APP_AI_MODE;
    else process.env.APP_AI_MODE = before;
  }
});
