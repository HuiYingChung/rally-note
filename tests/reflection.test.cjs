const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const reflect = require('../src/app/api/notes/reflect/route');
const draft = require('../src/app/api/notes/chat-draft/route');
const { formatChatAsNote, mergeLearnerContributions, REFLECTION_GREETING } = require('../src/lib/reflection-text');
const watsonx = require('../src/lib/watsonx');
const quota = require('../src/lib/rateLimiter');
const { clearCache } = require('../src/lib/resultCache');

const tutor = content => ({ role: 'tutor', content });
const learner = content => ({ role: 'learner', content });
const greeting = tutor(REFLECTION_GREETING);

async function post(route, body, cookie) {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = 'rallynote_learner=' + cookie;
  const response = await route.POST(new Request('http://localhost', {
    method: 'POST', headers, body: JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
}

test('a chat note preserves who said what, including repeated turns and line breaks', () => {
  const opening = '我想練輪轉。';
  const reply = 'Where was your partner?';
  const followUp = '我在後場。\n搭檔在前場。';
  const history = [greeting, learner(opening), tutor(reply), learner(followUp), tutor(reply), learner(followUp)];
  const transcript = ['You: ' + opening, 'AI tutor: ' + reply, 'You: ' + followUp, 'AI tutor: ' + reply, 'You: ' + followUp].join('\n\n');
  assert.equal(formatChatAsNote('原本的筆記', history), '原本的筆記\n\n' + transcript);
  assert.equal(formatChatAsNote(opening, history), transcript);
  assert.equal(formatChatAsNote(opening, [learner(opening + '搭檔在前面。')]), opening + '搭檔在前面。');
  assert.equal(formatChatAsNote('Net', [learner('Netherlands match')]), 'Net\n\nNetherlands match');
  assert.equal(formatChatAsNote('', [greeting, learner(opening)]), opening);
  assert.equal(formatChatAsNote('', [learner(opening), tutor(reply)]), 'You: ' + opening + '\n\nAI tutor: ' + reply);
});

test('draft shares preserve the original note once, including expansions and actual corrections', async () => {
  const original = 'We both went for the shot down the middle.';
  const expanded = original + ' I chose my forehand.';
  const correction = 'Actually, I chose my backhand.';
  const parts = [expanded, correction];
  const history = [greeting, learner(expanded), tutor('What did you try next?'), learner(correction)];
  const result = await post(draft, { existingText: original, history });
  assert.deepEqual(result, { status: 200, data: { draft: expanded + '\n\n' + correction } });
  assert.equal(result.data.draft, mergeLearnerContributions(original, parts));
  assert.equal(mergeLearnerContributions('I trained both days.', ['rain', 'I trained both days.']),
    'I trained both days.\n\nrain');
  assert.equal(mergeLearnerContributions('First serve.\nSecond serve.', ['Second serve. Third serve.']),
    'First serve.\nSecond serve.\n\nThird serve.');
  assert.equal(mergeLearnerContributions('', ['My reach', 'My reaction']), 'My reach My reaction');
});

test('review and local recovery preserve a Chinese or mixed-language opening once', async () => {
  for (const [opening, extra] of [['我練了短發球。', '教練提醒我放鬆。'], ['Ready？', '先放鬆！Move back.'], ['Short serve.', ' I moved back.']]) {
    const expanded = opening + extra;
    const history = [greeting, learner(expanded)];
    const review = await post(draft, { existingText: opening, review: true, history });
    assert.equal(review.status, 200);
    assert.equal(review.data.draft, expanded);
    assert.equal(mergeLearnerContributions(opening, [expanded]), expanded);
  }
  assert.equal(mergeLearnerContributions('第一句。\n第二句？', ['第二句？新動作。Keep going!']),
    '第一句。\n第二句？\n\n新動作。Keep going!');
});

test('only delivered follow-ups consume rounds; the third answer can be drafted but never requests a fourth', async () => {
  const history = [greeting, learner('I practised my serve.')];
  for (let roundCount = 0; roundCount < 3; roundCount++) {
    const response = await post(reflect, { history, roundCount });
    assert.equal(response.status, 200);
    assert.match(response.data.reply, /^[^?？]+\?$/u);
    history.push(tutor(response.data.reply), learner('My next step ' + roundCount + '.'));
  }
  for (const roundCount of [2, 3]) assert.equal((await post(reflect, { history, roundCount })).status, 400);
  assert.ok((await post(draft, { history })).data.draft.includes('My next step 2.'));
  // A quick first share can reach the server before the greeting is displayed.
  const quick = await post(reflect, { history: [learner('Which serve felt different?')], roundCount: 0 });
  assert.equal(quick.status, 200);
  assert.match(quick.data.reply, /^[^?？]+\?$/u);
  assert.equal((await post(reflect, { history: [greeting, learner('Short serve')], roundCount: 0.5 })).status, 400);
  assert.equal((await post(reflect, { history: [tutor('A misplaced follow-up?'), learner('A serve')], roundCount: 0 })).status, 400);
  assert.equal((await post(reflect, { history: [greeting, learner('A serve'), learner('I felt late.')], roundCount: 0 })).status, 200);
});

test('the tutor prompt and API allow a 600-character reply and reject a 601-character reply', async t => {
  const body = { history: [greeting, learner('I tried a shorter serve.')], roundCount: 0 };
  const atLimit = 'a'.repeat(599) + '?';
  const overLimit = 'a' + atLimit;
  process.env.APP_AI_MODE = 'live';
  t.after(() => { process.env.APP_AI_MODE = 'fixture'; clearCache(); });
  t.mock.method(quota, 'activeConfig', () => ({ profile: 'local' }));
  t.mock.method(watsonx, 'getWatsonxConfig', () => ({}));
  const chat = t.mock.method(watsonx, 'watsonxChat', async () => atLimit);

  assert.deepEqual(await post(reflect, body, randomUUID()), { status: 200, data: { reply: atLimit } });
  assert.match(chat.mock.calls[0].arguments[1], /\b600[\s-]+characters?\b/i);
  chat.mock.mockImplementation(async () => overLimit);
  const rejected = await post(reflect, body, randomUUID());
  assert.equal(rejected.status, 502);
  assert.equal(rejected.data.error.message, 'The tutor’s reply was too long to show. Your messages are still here. Try again or use this chat as a note.');
});

test('invalid model output is never cached; the same learner can retry the same inputs', async t => {
  const cookie = randomUUID();
  const history = [greeting, learner('I sent the lift too far.')];
  process.env.APP_AI_MODE = 'live';
  t.after(() => { process.env.APP_AI_MODE = 'fixture'; clearCache(); });
  t.mock.method(quota, 'activeConfig', () => ({ profile: 'local' }));
  t.mock.method(watsonx, 'getWatsonxConfig', () => ({}));
  const outputs = ['A statement.', 'Why? What would you do next?', 'What cue could help next time?',
    'x'.repeat(1001), 'I sent my lift too far.'];
  const chat = t.mock.method(watsonx, 'watsonxChat', async () => outputs.shift());
  const followUp = () => post(reflect, { history, roundCount: 0 }, cookie);
  for (let attempt = 0; attempt < 2; attempt++) {
    const rejected = await followUp();
    assert.equal(rejected.status, 502);
    assert.equal(rejected.data.error.message, 'The tutor’s reply didn’t end with one clear follow-up question. Your messages are still here. Try again or use this chat as a note.');
  }
  const validReply = await followUp();
  assert.deepEqual(validReply, { status: 200, data: { reply: 'What cue could help next time?' } });
  assert.deepEqual(await followUp(), validReply);
  const makeDraft = () => post(draft, { history }, cookie);
  assert.equal((await makeDraft()).status, 502);
  const validDraft = await makeDraft();
  assert.deepEqual(validDraft, { status: 200, data: { draft: 'I sent my lift too far.' } });
  assert.deepEqual(await makeDraft(), validDraft);
  assert.equal(chat.mock.callCount(), 5);
});

test('a first-turn doubles question in Chinese accepts either final question mark and rejects two questions', async t => {
  const body = { history: [greeting, learner('雙打輪轉的時候，我不知道什麼時候可以從後場去前場')], roundCount: 0 };
  process.env.APP_AI_MODE = 'live';
  t.after(() => { process.env.APP_AI_MODE = 'fixture'; });
  t.mock.method(watsonx, 'getWatsonxConfig', () => ({}));
  const stem = 'Before moving forward, where was your partner';
  const chat = t.mock.method(watsonx, 'watsonxChat', async () => stem + '？');
  for (const ending of ['？', '?']) {
    const reply = stem + ending;
    chat.mock.mockImplementation(async () => reply);
    assert.deepEqual(await post(reflect, body), { status: 200, data: { reply } });
  }
  chat.mock.mockImplementation(async () => stem + '？ What happened next?');
  assert.equal((await post(reflect, body)).status, 502);
});

test('live draft can retry a copied opening sentence and keeps a distinct learner correction', async t => {
  const cookie = randomUUID();
  const original = 'I chose my forehand.';
  const expansion = 'We both went for the shot.';
  const correction = 'Actually, I chose my backhand.';
  const body = { existingText: original, history: [
    greeting, learner(original + ' ' + expansion), tutor('What happened next?'), learner(correction),
  ] };
  const correctedDraft = [original, expansion, correction].join(' ');
  const outputs = [original + '\n\n' + correctedDraft, correctedDraft];
  process.env.APP_AI_MODE = 'live';
  t.after(() => { process.env.APP_AI_MODE = 'fixture'; clearCache(); });
  t.mock.method(quota, 'activeConfig', () => ({ profile: 'local' }));
  t.mock.method(watsonx, 'getWatsonxConfig', () => ({}));
  const chat = t.mock.method(watsonx, 'watsonxChat', async () => outputs.shift());
  const makeDraft = () => post(draft, body, cookie);
  assert.equal((await makeDraft()).status, 502);
  const validDraft = await makeDraft();
  assert.deepEqual(validDraft, { status: 200, data: { draft: correctedDraft } });
  assert.deepEqual(await makeDraft(), validDraft);
  assert.equal(chat.mock.callCount(), 2);
});

test('chat review keeps learner observations, reported feedback and optional AI advice apart', async t => {
  const mode = process.env.APP_AI_MODE;
  process.env.APP_AI_MODE = 'fixture';
  t.after(() => { if (mode === undefined) delete process.env.APP_AI_MODE; else process.env.APP_AI_MODE = mode; });
  const { POST } = require('../src/app/api/notes/chat-draft/route');
  const original = 'I practiced serves.';
  const feedback = 'My coach said to change my grip.';
  const request = new Request('http://localhost/api/notes/chat-draft', { method: 'POST', body: JSON.stringify({
    existingText: original, review: true, history: [
      { role: 'learner', content: feedback },
      { role: 'tutor', content: 'Try warming up with a target.' }
    ]
  }) });
  const response = await POST(request);
  assert.equal(response.status, 200);
  const { draft, review } = await response.json();
  assert.ok(draft.includes(original) && draft.includes(feedback));
  assert.ok(!draft.includes('target'));
  assert.deepEqual(review.practiceTopics, [original]);
  assert.deepEqual(review.coachReminders, [feedback]);
  assert.ok(review.aiSuggestions.length > 0);
});
