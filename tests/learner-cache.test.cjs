const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { cachedLiveCall, clearCache, sharedResult } = require('../src/lib/resultCache');
const summary = require('../src/app/api/notes/summarize/route');

function redisResults() {
  const values = new Map();
  const command = async ([op, scriptOrKey, , key, owner, arg]) => {
    if (op === 'GET') return values.get(scriptOrKey) ?? null;
    assert.equal(op, 'EVAL');
    if (scriptOrKey.includes("return 'owner'")) {
      if (values.has(key)) return values.get(key);
      values.set(key, owner);
      return 'owner';
    }
    if (values.get(key) !== owner) return 0;
    if (scriptOrKey.includes("'DEL'")) values.delete(key);
    else values.set(key, arg);
    return 1;
  };
  return { command, values };
}

function live(t) {
  const nonce = randomUUID();
  const config = { APP_AI_MODE: 'live', APP_RATE_PROFILE: 'public', WATSONX_APIKEY: nonce,
    WATSONX_MODEL_ID: 'test-model', WATSONX_PROJECT_ID: 'test-project', WATSONX_URL: 'https://chat.test',
    RATE_REDIS_REST_URL: 'https://store.test', RATE_REDIS_REST_TOKEN: 'fake-test-token' };
  const before = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
  Object.assign(process.env, config);
  clearCache();
  t.after(() => {
    clearCache();
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const store = redisResults();
  const calls = { chat: 0, reserved: 0, allowance: Infinity, fail: false, store };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const host = new URL(url).hostname;
    if (host === 'iam.cloud.ibm.com') return Response.json({ access_token: 'test-token', expires_in: 3600 });
    if (host === 'store.test') {
      const args = JSON.parse(init.body);
      if (args[3] === 'rallynote:ibm:public:attempts:v1') {
        if (calls.reserved >= calls.allowance) return Response.json({ result: [0, 19] });
        if (args.at(-1) === 'reserve') calls.reserved++;
        return Response.json({ result: [1, 0] });
      }
      return Response.json({ result: await store.command(args) });
    }
    assert.equal(host, 'chat.test');
    calls.chat++;
    if (calls.fail) return new Response('test upstream failure', { status: 503 });
    const note = JSON.parse(init.body).messages.at(-1).content;
    return Response.json({ choices: [{ message: {
      content: JSON.stringify({ practiceTopics: [note], coachReminders: [] }),
    } }] });
  });
  return calls;
}

function headers(learner) {
  return learner ? { cookie: 'rallynote_learner=' + learner } : {};
}

function postSummary(learner, text) {
  return summary.POST(new Request('http://localhost/api/notes/summarize', {
    method: 'POST', headers: { ...headers(learner), 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  }));
}

test('scoped summary coalesces, reuses at quota across workers, and invalidates changed content/model', async t => {
  const mock = live(t);
  const learner = randomUUID(), other = randomUUID();
  const note = 'I practiced clears.';
  const repeated = await Promise.all([postSummary(learner, note), postSummary(learner, note)]);
  assert.deepEqual(repeated.map(r => r.status), [200, 200]);
  assert.equal(mock.reserved, 1);
  assert.equal(mock.chat, 1);

  clearCache(); // another worker starts without in-process results
  mock.allowance = 1;
  assert.equal((await postSummary(learner, note)).status, 200);
  const blocked = await postSummary(other, note);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '19');
  assert.equal(mock.chat, 1);

  mock.allowance = Infinity;
  assert.equal((await postSummary(other, note)).status, 200);
  assert.equal((await postSummary(learner, 'I practiced my backhand.')).status, 200);
  process.env.WATSONX_MODEL_ID = 'different-test-model';
  assert.equal((await postSummary(learner, note)).status, 200);
  assert.equal(mock.chat, 4);
  assert.equal(mock.reserved, 4);
  const persisted = JSON.stringify([...mock.store.values]);
  for (const secret of [learner, other, note, 'my backhand', 'practiceTopics']) {
    assert.ok(!persisted.includes(secret));
  }
});

test('an explicit retry can recover from a failed inference; unscoped requests never share results', async t => {
  const mock = live(t);
  const learner = randomUUID(), note = 'I practiced clears.';
  mock.fail = true;
  assert.equal((await postSummary(learner, note)).status, 503);
  assert.equal(mock.reserved, 1);
  assert.equal(mock.chat, 1);
  mock.fail = false;
  assert.equal((await postSummary(learner, note)).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await postSummary('', note)).status, 200);
  assert.equal(mock.chat, 4);
  assert.equal(mock.reserved, 4);
});

test('the current summary bypasses older cached results that did not check coach attribution', async t => {
  const mock = live(t);
  const learner = randomUUID(), note = 'I want to loosen my grip.';
  const priorRequest = new Request('http://localhost', { headers: headers(learner) });
  await cachedLiveCall(priorRequest, 'summarize', [note, false], async () => ({ practiceTopics: [], coachReminders: [note] }));
  const response = await postSummary(learner, note);
  assert.deepEqual(await response.json(), { practiceTopics: [note], coachReminders: [] });
  assert.equal(mock.chat, 1);
});

test('disconnect after reservation keeps the paid result for a retry with a fresh signal', async t => {
  const mock = live(t);
  const learner = randomUUID(), note = 'I practiced my serve.';
  const abort = new AbortController();
  let admitted, finish;
  const started = new Promise(resolve => { admitted = resolve; });
  const wait = new Promise(resolve => { finish = resolve; });
  const wx = require('../src/lib/watsonx');
  const original = wx.summarizeWithWatsonx;
  t.mock.method(wx, 'summarizeWithWatsonx', async (...args) => {
    const result = await original(...args);
    admitted();
    await wait;
    return result;
  });
  const first = summary.POST(new Request('http://localhost', { method: 'POST', headers: headers(learner),
    body: JSON.stringify({ text: note }), signal: abort.signal }));
  await started;
  abort.abort();
  assert.equal((await first).status, 504);
  const retry = postSummary(learner, note);
  finish();
  assert.equal((await retry).status, 200);
  assert.equal(mock.reserved, 1);
  assert.equal(mock.chat, 1);
});

test('two independent workers share one in-flight provider result; a failed owner is never auto-retried', async () => {
  const store = redisResults(), secret = randomBytes(32);
  const key = 'mock:operation';
  let dispatches = 0, finish;
  const work = () => { dispatches++; return new Promise(resolve => { finish = resolve; }); };
  const leader = sharedResult(key, secret, work, store.command);
  await new Promise(resolve => setImmediate(resolve));
  const follower = sharedResult(key, secret, work, store.command);
  finish('private text');
  assert.deepEqual(await Promise.all([leader, follower]), ['private text', 'private text']);
  assert.equal(dispatches, 1);
  assert.ok(!store.values.get(key).includes('private text'));

  let stop;
  const broken = () => { dispatches++; return new Promise((_, reject) => { stop = reject; }); };
  const owner = sharedResult('mock:failed', secret, broken, store.command);
  await new Promise(resolve => setImmediate(resolve));
  const waiter = sharedResult('mock:failed', secret, broken, store.command);
  stop(new Error('mock provider unavailable'));
  const outcomes = await Promise.allSettled([owner, waiter]);
  assert.deepEqual(outcomes.map(o => o.status), ['rejected', 'rejected']);
  assert.equal(dispatches, 2);
});

test('the page request establishes a private host-only learner cookie before API calls', () => {
  const { NextRequest } = require('next/server');
  const { middleware } = require('../src/middleware');
  const { learnerScope } = require('../src/lib/learnerScope');
  const open = () => middleware(new NextRequest('https://rallynote.test/calendar'));
  const first = open(), other = open();
  const cookie = first.cookies.get('rallynote_learner');
  assert.ok(cookie.httpOnly);
  assert.ok(cookie.secure);
  assert.equal(cookie.domain, undefined);
  assert.notEqual(cookie.value, other.cookies.get('rallynote_learner').value);
  assert.equal(learnerScope(first.headers.get('x-middleware-request-cookie')), cookie.value);
  const returning = middleware(new NextRequest('https://rallynote.test/notes', {
    headers: { cookie: 'rallynote_learner=' + cookie.value },
  }));
  assert.equal(returning.cookies.get('rallynote_learner'), undefined);
});

test('a cache write failure after a paid success still delivers its validated value', async () => {
  const store = redisResults();
  let attempts = 0;
  const value = await sharedResult('mock:write-failure', randomBytes(32), async () => {
    attempts++;
    return 'private transcript';
  }, args => {
    if (args[1].includes('== ARGV[1]')) throw new Error('store unavailable');
    return store.command(args);
  });
  assert.equal(value, 'private transcript');
  assert.equal(attempts, 1);
});
