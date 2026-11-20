const test = require('node:test');
const assert = require('node:assert/strict');
const check = require('../src/app/api/knowledge/check/route');
const related = require('../src/app/api/knowledge/related/route');
const brief = require('../src/app/api/lessons/brief/route');
const { reviewedTeachingCards } = require('../src/lib/knowledge');
const quota = require('../src/lib/rateLimiter');
const { randomUUID } = require('node:crypto');
const { clearCache } = require('../src/lib/resultCache');

const card = reviewedTeachingCards.find(item => item.id === 'topic-doublesdefence');
const targetDate = '2026-11-24';

async function post(route, data, learner) {
  const request = new Request('http://localhost', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(learner ? { cookie: 'rallynote_learner=' + learner } : {}) },
    body: JSON.stringify(data),
  });
  const response = await route.POST(request);
  return { status: response.status, body: await response.json() };
}

function mockLive(t) {
  const config = {
    APP_AI_MODE: 'live',
    APP_RATE_PROFILE: 'public',
    WATSONX_APIKEY: 'mock-' + randomUUID(),
    WATSONX_PROJECT_ID: '11111111-2222-4333-8444-555555555555',
    WATSONX_MODEL_ID: 'ibm/granite-test',
    WATSONX_URL: 'https://us-south.ml.cloud.ibm.com',
  };
  const original = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  t.mock.method(quota, 'checkProviderAvailability', async () => {});
  const reserve = t.mock.method(quota, 'reserveProviderAttempt', async () => {});
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    assert.equal(reserve.mock.callCount(), mock.calls.length);
  });

  const mock = { calls: [], iamCalls: 0, reply: null };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (new URL(url).hostname === 'iam.cloud.ibm.com') {
      mock.iamCalls++;
      return Response.json({ access_token: 'test-token', expiration: Math.floor(Date.now() / 1000) + 3600 });
    }
    assert.equal(new URL(url).hostname, 'us-south.ml.cloud.ibm.com');
    mock.calls.push(JSON.parse(init.body));
    if (mock.reply instanceof Response) return mock.reply.clone();
    return Response.json({ choices: [{ message: { role: 'assistant', content: JSON.stringify(mock.reply) } }] });
  });
  return mock;
}

test('live source checks cite the retrieved UGA passage and decline more specific claims without an IBM call', async t => {
  const ibm = mockLive(t);
  ibm.reply = { supported: true, sourceId: card.id, answer: card.passage };
  for (const question of [
    'How should doubles partners stand when defending?',
    'What is the defensive formation for doubles?',
    'How should we position ourselves when defending in doubles?',
  ]) {
    const result = await post(check, { question });
    assert.equal(result.status, 200);
    assert.equal(result.body.outcome, 'supported');
    assert.equal(result.body.answer, card.passage);
    assert.deepEqual(result.body.citations.map(c => [c.cardId, c.sourceUrl]), [[card.id, card.sourceUrl]]);
  }
  for (const question of [
    'After I lift cross-court, who covers the middle?',
    'What formation should we use when defending in doubles and who covers the middle?',
    'What is the recommended defensive formation in doubles after a partner injures their ankle?',
  ]) {
    assert.deepEqual(await post(check, { question }), { status: 200, body: { outcome: 'insufficient_evidence' } });
  }
  assert.equal(ibm.calls.length, 3);
});

test('live source checks distinguish unsupported, fabricated answers, invalid citations, and provider outages', async t => {
  const ibm = mockLive(t);
  const question = 'What is the recommended defensive formation in doubles?';
  for (const reply of [
    { supported: true, sourceId: 'another-card', answer: card.passage },
    { supported: true, sourceId: card.id, answer: 'The left partner always covers the middle.' },
  ]) {
    ibm.reply = reply;
    const { status, body } = await post(check, { question });
    assert.equal(status, 502);
    assert.ok(body.error);
    assert.equal(body.answer, undefined);
  }
  ibm.reply = new Response('Unavailable', { status: 503 });
  const outage = await post(check, { question });
  assert.equal(outage.status, 503);
  assert.equal(outage.body.outcome, undefined);
  ibm.reply = { supported: false };
  assert.deepEqual(await post(check, { question }), { status: 200, body: { outcome: 'insufficient_evidence' } });
  assert.equal(ibm.calls.length, 4);
});

test('opening related concepts is local, repeatable, and uses only reviewed citations in either mode', async t => {
  const ibm = mockLive(t);
  const shortServe = reviewedTeachingCards.find(item => item.id === 'topic-shortserve');
  for (const mode of ['fixture', 'live']) {
    process.env.APP_AI_MODE = mode;
    for (const [text, expected] of [['We worked on doubles defence.', card], ['I practiced short serves.', shortServe]]) {
      const payload = { text, sourceUrl: 'https://example.invalid/forged', explanation: 'forged' };
      const [first, second] = await Promise.all([post(related, payload), post(related, payload)]);
      assert.deepEqual(second, first);
      assert.equal(first.status, 200);
      assert.equal(first.body.cardId, expected.id);
      assert.equal(first.body.explanation, expected.passage);
      assert.equal(first.body.citations[0].sourceUrl, expected.sourceUrl);
      assert.equal(first.body.citations[0].license, expected.license);
      assert.equal(new URL(first.body.citations[0].licenseUrl).protocol, 'https:');
    }
    assert.deepEqual(await post(related, { text: 'Which train leaves tomorrow?', topicIds: [card.id] }),
      { status: 200, body: { outcome: 'no_match' } });
  }
  assert.equal(ibm.calls.length, 0);
  assert.equal(ibm.iamCalls, 0);
});

test('a local evidence miss needs neither provider credentials nor quota in live mode', async t => {
  const ibm = mockLive(t);
  delete process.env.WATSONX_APIKEY;
  assert.deepEqual(await post(check, { question: 'Which train leaves tomorrow?' }),
    { status: 200, body: { outcome: 'insufficient_evidence' } });
  const available = await post(check, { question: 'How should doubles partners stand when defending?' });
  assert.equal(available.status, 503);
  assert.equal(ibm.calls.length, 0);
  assert.equal(ibm.iamCalls, 0);
});

test('source checks share one attempt across double clicks and revisits, then refresh when the card changes', async t => {
  const ibm = mockLive(t);
  t.mock.method(quota, 'activeConfig', () => ({ profile: 'local' }));
  clearCache();
  t.after(clearCache);
  const learner = randomUUID();
  const question = 'How should doubles partners stand when defending?';
  const payload = { question, answer: 'forged', citations: [{ cardId: 'forged' }] };
  ibm.reply = { supported: true, sourceId: card.id, answer: card.passage };
  const [first, second] = await Promise.all([post(check, payload, learner), post(check, payload, learner)]);
  assert.equal(first.status, 200);
  assert.equal(first.body.answer, card.passage);
  assert.equal(first.body.citations[0].cardId, card.id);
  assert.equal(first.body.citations[0].sourceUrl, card.sourceUrl);
  assert.deepEqual(second, first);
  const apiKey = process.env.WATSONX_APIKEY;
  delete process.env.WATSONX_APIKEY;
  assert.deepEqual(await post(check, payload, learner), first);
  assert.equal(ibm.calls.length, 1);
  assert.equal(ibm.iamCalls, 1);

  process.env.WATSONX_APIKEY = apiKey;
  const previousVersion = card.contentVersion;
  t.after(() => { card.contentVersion = previousVersion; });
  card.contentVersion = previousVersion + '-updated';
  const updated = await post(check, payload, learner);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.citations[0].contentVersion, card.contentVersion);
  assert.equal(ibm.calls.length, 2);
});

test('a live brief cites only the current request and declines novel or misattributed guidance', async t => {
  const ibm = mockLive(t);
  const serve = { id: 'serve', text: 'I practiced low serves.' };
  const defence = { id: 'defence', text: 'We worked on side-by-side defence.' };
  const payload = { targetDate, noteExcerpts: [serve, defence] };
  for (const reply of [
    { focus: 'Always hit ten short serves before a game.', sourceNoteIds: ['serve'] },
    { focus: serve.text, sourceNoteIds: ['defence'] },
    { focus: serve.text, sourceNoteIds: ['serve', 'missing'] },
    { focus: serve.text, sourceNoteIds: [] },
  ]) {
    ibm.reply = reply;
    const invalid = await post(brief, payload);
    assert.equal(invalid.status, 502);
    assert.equal(invalid.body.focus, undefined);
  }
  ibm.reply = { focus: serve.text, sourceNoteIds: [serve.id] };
  assert.deepEqual(await post(brief, payload), { status: 200, body: ibm.reply });
  const empty = await post(brief, { targetDate, noteExcerpts: [] });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.sourceNoteIds, []);
  assert.equal(ibm.calls.length, 5);
});
