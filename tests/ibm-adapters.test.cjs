'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const limiter = require('../src/lib/rateLimiter');
const wx = require('../src/lib/watsonx');
const { runWithAiDeadline, AiDeadlineError } = require('../src/lib/ai-deadline');
const { AI_BUDGET_HEADER, aiRequestHeaders } = require('../src/lib/ai-timing');

function mockIBM(t) {
  const prefix = randomUUID();
  const vars = {
    WATSONX_APIKEY: 'test-wx-' + prefix,
    WATSONX_URL: 'https://watsonx.example.test', WATSONX_PROJECT_ID: 'test-project',
    WATSONX_MODEL_ID: 'test-model',
  };
  for (const [key, value] of Object.entries(vars)) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const calls = { iam: [], chat: [], slots: 0, preflights: 0 };
  const answers = {
    iam: key => Response.json({ access_token: 'token-' + key, expires_in: 3600 }),
    chat: () => Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] }),
  };
  t.mock.method(limiter, 'checkProviderAvailability', async () => { calls.preflights++; });
  t.mock.method(limiter, 'reserveProviderAttempt', async () => { calls.slots++; });
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    if (url.hostname === 'iam.cloud.ibm.com') {
      assert.equal(url.pathname, '/identity/token');
      const form = new URLSearchParams(init.body);
      assert.equal(form.get('grant_type'), 'urn:ibm:params:oauth:grant-type:apikey');
      const key = form.get('apikey');
      calls.iam.push(key);
      return answers.iam(key);
    }
    assert.equal(url.hostname, 'watsonx.example.test');
    calls.chat.push({ url, ...init, json: JSON.parse(init.body) });
    return answers.chat();
  });
  function reply(text, reason = 'stop') {
    answers.chat = () => Response.json({ choices: [{ message: { content: text }, finish_reason: reason }] });
  }
  return { vars, calls, answers, reply };
}

const say = () => wx.watsonxChat([{ role: 'user', content: 'Practice' }]);

test('chat sends correct wire fields and authenticated token', async t => {
  const { vars, calls, reply } = mockIBM(t);
  const note = 'Practised short serves. Coach said to lower my elbow.';
  const summary = { practiceTopics: ['Practised short serves'], coachReminders: ['lower my elbow'] };
  reply(JSON.stringify(summary));
  const [first, second] = await Promise.all([wx.summarizeWithWatsonx(note), wx.summarizeWithWatsonx(note)]);
  assert.deepEqual(first, summary);
  assert.deepEqual(second, summary);
  assert.deepEqual(calls.iam, [vars.WATSONX_APIKEY]);
  assert.equal(calls.slots, 2);
  assert.equal(calls.preflights, 1);
  const req = calls.chat[0];
  assert.equal(req.url.pathname, '/ml/v1/text/chat');
  assert.equal(req.url.searchParams.get('version'), '2024-05-31');
  assert.equal(req.json.model_id, vars.WATSONX_MODEL_ID);
  assert.equal(req.json.project_id, vars.WATSONX_PROJECT_ID);
  assert.equal(req.json.max_completion_tokens, 1024);
  assert.equal(req.json.temperature, 0.1);
  assert.equal(req.json.parameters, undefined);
  assert.deepEqual(req.json.messages.map(m => m.role), ['system', 'user']);
  assert.equal(req.headers.Authorization, 'Bearer token-' + vars.WATSONX_APIKEY);
});

test('coach feedback requires attributed context and keeps negative or conflicting source statements intact', async t => {
  const { reply } = mockIBM(t);
  const samples = [
    ['I want to loosen my grip.', 'loosen my grip', [], ['I want to loosen my grip.']],
    ['I wish my coach said to rotate.', 'rotate', [], ['I wish my coach said to rotate.']],
    ['My coach never told me to rotate.', 'rotate', [], ['My coach never told me to rotate.']],
    ['Coach said to rotate, but I decided to lift.', 'lift', [], ['Coach said to rotate, but I decided to lift.']],
    ['教練沒有說要挑球。', '挑球', [], ['教練沒有說要挑球。']],
    ['My coach told me not to lift.', 'lift', ['My coach told me not to lift.'], []],
    ['教練提醒我放鬆。', '放鬆', ['放鬆'], []],
    ['Coach said to lift. Coach said not to lift.', 'lift', ['Coach said to lift.', 'Coach said not to lift.'], []],
  ];
  for (const [input, extracted, coachReminders, practiceTopics] of samples) {
    reply(JSON.stringify({ practiceTopics: [], coachReminders: [extracted] }));
    assert.deepEqual(await wx.summarizeWithWatsonx(input), { practiceTopics, coachReminders }, input);
  }
});

test('IAM and inference share a deadline and consume one reservation for 10s authentication plus 22s inference', async t => {
  const { calls, answers } = mockIBM(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  answers.iam = () => { now += 10_000; return Response.json({ access_token: 'fixture-token', expires_in: 3600 }); };
  answers.chat = () => { now += 22_000; return Response.json({ choices: [{ message: { content: 'Fixture response.' } }] }); };
  const request = new Request('http://localhost', { headers: aiRequestHeaders(now) });
  assert.equal(await runWithAiDeadline(request, say), 'Fixture response.');
  assert.equal(calls.slots, 1);
  assert.equal(calls.chat.length, 1);
  const expired = new Request('http://localhost', { headers: { [AI_BUDGET_HEADER]: '0' } });
  await assert.rejects(runWithAiDeadline(expired, say), AiDeadlineError);
  assert.equal(calls.slots, 1);
});

test('a request expiring before admission dispatches no inference, an exhausted admitted operation consumes one slot', async t => {
  const { calls, answers } = mockIBM(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  answers.iam = () => { now += 11_000; return Response.json({ access_token: 'fixture-token', expires_in: 3600 }); };
  const request = () => new Request('http://localhost', { headers: { [AI_BUDGET_HEADER]: '10000' } });
  await assert.rejects(runWithAiDeadline(request(), say), AiDeadlineError);
  assert.equal(calls.slots, 0);
  answers.chat = () => { now += 12_000; return Response.json({ choices: [{ message: { content: 'Too late.' } }] }); };
  await assert.rejects(runWithAiDeadline(request(), say), AiDeadlineError);
  assert.equal(calls.slots, 1);
  assert.equal(calls.chat.length, 1);
});

test('shared credential expires using the IAM expiry rather than a fixed lifetime', async t => {
  const { calls, answers } = mockIBM(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  answers.iam = () => Response.json({ access_token: 'token', expiration: Math.floor(now / 1000) + 120 });
  await Promise.all([say(), say()]);
  assert.equal(calls.iam.length, 1);
  now += 121_000;
  await say();
  assert.equal(calls.iam.length, 2);
});

test('invalid config, malformed IAM response and denied reservation make zero billable calls', async t => {
  const { calls, answers, vars } = mockIBM(t);
  process.env.WATSONX_URL = 'bad URL';
  await assert.rejects(say, wx.WatsonxConfigError);
  assert.equal(calls.iam.length, 0);
  process.env.WATSONX_URL = vars.WATSONX_URL;
  answers.iam = () => Response.json({ access_token: 'token', expiration: 1 });
  await assert.rejects(say, /expiration/);
  assert.equal(calls.slots, 0);
  assert.equal(calls.chat.length, 0);
  answers.iam = () => Response.json({ access_token: 'valid', expires_in: 3600 });
  const denied = new Error('local quota unavailable');
  t.mock.method(limiter, 'reserveProviderAttempt', async () => { throw denied; });
  await assert.rejects(say, err => err === denied);
  assert.equal(calls.chat.length, 0);
});

test('a cold token check stops before IAM when the budget store is unavailable', async t => {
  const { calls } = mockIBM(t);
  const denied = new Error('budget unavailable');
  t.mock.method(limiter, 'checkProviderAvailability', async () => { throw denied; });
  await assert.rejects(say, err => err === denied);
  assert.equal(calls.iam.length, 0);
  assert.equal(calls.chat.length, 0);
});

test('watsonx rejects malformed and ungrounded AI output', async t => {
  const { reply } = mockIBM(t);
  for (const output of ['not JSON', '{}', '[]', '{"practiceTopics":[2],"coachReminders":[]}',
    '{"practiceTopics":["invented activity"],"coachReminders":[]}']) {
    reply(output);
    await assert.rejects(() => wx.summarizeWithWatsonx('Short serves.'), wx.WatsonxError);
  }
  reply('{"practiceTopics":[],"coachReminders":[]}', 'length');
  await assert.rejects(() => wx.summarizeWithWatsonx('Short serves.'), /incomplete/);
  reply('{"cardId":"unknown"}');
  await assert.rejects(() => wx.findRelatedConceptWithWatsonx('doubles', [{ id: 'one', passage: 'doubles', title: 't' }]), /citation/);
});

test('answers require the supplied ID and passage, briefs require evidence from every cited note', async t => {
  const { reply } = mockIBM(t);
  const passage = 'Partners stand side by side.';
  const check = () => wx.checkQuestionWithWatsonx('Which formation?', passage, 'one');
  reply(JSON.stringify({ supported: true, sourceId: 'one', answer: passage }));
  assert.deepEqual(await check(), { supported: true, answer: passage });
  reply('{"supported":false}');
  assert.deepEqual(await check(), { supported: false });
  reply(JSON.stringify({ supported: true, sourceId: 'other', answer: passage }));
  await assert.rejects(check, /citation/);
  reply(JSON.stringify({ supported: true, sourceId: 'one', answer: 'Always cover the middle.' }));
  await assert.rejects(check, /citation/);
  const excerpts = [{ id: 'n1', text: 'Lift high. Widen stance.' }, { id: 'n2', text: 'Short serves.' }];
  const brief = () => wx.generateBriefWithWatsonx('2026-11-22', excerpts);
  reply('{"focus":"Widen stance.","sourceNoteIds":["n1"]}');
  assert.deepEqual(await brief(), { focus: 'Widen stance.', sourceNoteIds: ['n1'] });
  for (const ids of [[], ['n2'], ['n1', 'unknown'], ['n1', 'n1']]) {
    reply(JSON.stringify({ focus: 'Widen stance.', sourceNoteIds: ids }));
    await assert.rejects(brief, /unsupported/);
  }
});

test('reviewed candidates constrain concept matching and an empty brief needs no provider', async t => {
  const { calls, reply } = mockIBM(t);
  const candidates = [{ id: 'formation', title: 'Defensive formation', passage: 'Stand side by side.' }];
  assert.deepEqual(await wx.findRelatedConceptWithWatsonx('serves', []), { matched: false });
  assert.equal((await wx.generateBriefWithWatsonx('2026-11-22', [])).sourceNoteIds.length, 0);
  assert.equal(calls.iam.length, 0);
  reply('{"cardId":null}');
  assert.deepEqual(await wx.findRelatedConceptWithWatsonx('short serves', candidates), { matched: false });
  reply('{"cardId":"formation"}');
  assert.deepEqual(await wx.findRelatedConceptWithWatsonx('defending', candidates), { matched: true, cardId: 'formation' });
  reply('How should I adjust my short serve?');
  assert.equal(await wx.suggestQuestionWithWatsonx('Practice: short serve.'), 'How should I adjust my short serve?');
  reply('Multiple lines are junk.\nEven with a question mark?');
  await assert.rejects(() => wx.suggestQuestionWithWatsonx('Practice: short serve.'), /invalid question/);
  reply('How should we rotate when our opponents lift?');
  assert.equal(await wx.suggestQuestionWithWatsonx('今天練雙打輪轉。'), 'How should we rotate when our opponents lift?');
  reply('今天練習什麼？');
  await assert.rejects(() => wx.suggestQuestionWithWatsonx('今天練雙打輪轉。'), /invalid question/);
  assert.equal(calls.slots, 6);
});

test('provider errors, invalid JSON and network errors are safe and never retried', async t => {
  const { calls, answers } = mockIBM(t);
  answers.chat = () => new Response('Private lesson note in upstream error', { status: 429 });
  await assert.rejects(say, err => err instanceof wx.WatsonxError && err.retryable &&
    err.message === 'The AI service is busy. Please try again later.');
  assert.equal(calls.chat.length, 1);
  answers.chat = () => { throw new Error('private network detail'); };
  await assert.rejects(say, err => err.retryable && !err.message.includes('private network detail'));
  assert.equal(calls.chat.length, 2);
  assert.equal(calls.slots, 2);
});
