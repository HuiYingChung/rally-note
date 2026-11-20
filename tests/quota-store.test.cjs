'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { once } = require('node:events');
const { Worker } = require('node:worker_threads');
const quotaPath = require.resolve('../src/lib/rateLimiter');
const { activeConfig, reserveProviderAttempt, checkProviderAvailability, quotaErrorResponse } = require(quotaPath);
const listenerKey = Symbol.for('rallynote.loopback.dev.listener');
const minute = 60000;
const day = 86400000;

function settings(t, env) {
  for (const [name, value] of Object.entries(env)) {
    const original = process.env[name];
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name]; else process.env[name] = original;
    });
  }
}

async function localDev(t) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'rallynote-quota-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  settings(t, {
    NODE_ENV: 'development', APP_AI_MODE: 'live', APP_RATE_PROFILE: 'local', RATE_LOCAL_STORE_DIR: tmp,
    RATE_LOCAL_PER_MINUTE: '20', RATE_LOCAL_PER_DAY: '120', CI: undefined, VERCEL: undefined,
    VERCEL_ENV: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined, AWS_EXECUTION_ENV: undefined,
    K_SERVICE: undefined, FLY_APP_NAME: undefined, NETLIFY: undefined, RENDER: undefined,
    RAILWAY_ENVIRONMENT: undefined, WEBSITE_SITE_NAME: undefined, CF_PAGES: undefined,
    CODESPACES: undefined, GITPOD_WORKSPACE_ID: undefined,
  });
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  process[listenerKey] = server;
  t.after(async () => { delete process[listenerKey]; await new Promise(resolve => server.close(resolve)); });
  return tmp;
}

function quotaDenied(status, wait) {
  return err => {
    const response = quotaErrorResponse(err);
    assert.equal(response?.status, status);
    if (wait !== undefined) assert.equal(response.headers.get('Retry-After'), String(wait));
    return true;
  };
}

test('higher budget requires explicit development, a verified loopback listener, and no hosted runtime', async t => {
  await localDev(t);
  assert.equal(activeConfig().profile, 'local');
  const server = process[listenerKey];
  delete process[listenerKey];
  assert.equal(activeConfig().profile, 'public');
  process[listenerKey] = server;
  process.env.VERCEL_ENV = 'preview';
  assert.deepEqual([activeConfig().profile, activeConfig().perMinute, activeConfig().perDay], ['public', 5, 30]);
  delete process.env.VERCEL_ENV;
  process.env.NODE_ENV = 'production';
  assert.equal(activeConfig().profile, 'public');
});

test('local minute and day quotas charge only dispatches, span restarts and reopen exactly at expiration', async t => {
  await localDev(t);
  const start = Date.UTC(2026, 1, 1);
  let now = start;
  t.mock.method(Date, 'now', () => now);
  let dispatched = 0;
  const operation = async () => { await checkProviderAvailability(); await reserveProviderAttempt(); dispatched++; };
  for (let i = 0; i < 20; i++) await operation();
  await assert.rejects(operation, quotaDenied(429, 60));
  assert.equal(dispatched, 20);
  // Re-importing opens a fresh SQLite connection, including when the server process restarts.
  delete require.cache[quotaPath];
  await assert.rejects(require(quotaPath).reserveProviderAttempt(), err => err.status === 429);
  for (let i = 0; i < 100; i++) { now = start + (i + 1) * minute; await operation(); }
  await assert.rejects(operation, quotaDenied(429, (day - 100 * minute) / 1000));
  assert.equal(dispatched, 120);
  now = start + day;
  await operation();
  assert.equal(dispatched, 121);
});

test('independent local workers competing for the final slot dispatch once', async t => {
  await localDev(t);
  process.env.RATE_LOCAL_PER_MINUTE = '1';
  const register = require.resolve('./register.cjs');
  const workerSource = `
    const { parentPort, workerData } = require('node:worker_threads');
    const net = require('node:net');
    require(workerData.register);
    process.env.APP_AI_MODE = 'live';
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      process[Symbol.for('rallynote.loopback.dev.listener')] = server;
      const quota = require(workerData.quotaPath);
      parentPort.postMessage('ready');
      parentPort.once('message', async () => {
        try { await quota.reserveProviderAttempt(); parentPort.postMessage(200); }
        catch (error) { parentPort.postMessage(error.status); }
        finally { server.close(); parentPort.close(); }
      });
    });
  `;
  const workers = Array.from({length: 2}, () => new Worker(workerSource, {
    eval: true, workerData: { register, quotaPath }, execArgv: [],
  }));
  t.after(() => Promise.all(workers.map(worker => worker.terminate())));
  await Promise.all(workers.map(worker => once(worker, 'message')));
  const replies = Promise.all(workers.map(worker => once(worker, 'message')));
  workers.forEach(worker => worker.postMessage('dispatch'));
  assert.deepEqual((await replies).flat().sort(), [200, 429]);
});

/** A shared Redis REST test double with its own clock, independent of the application. */
function redisService(t, provider) {
  const state = { now: Date.UTC(2026, 1, 1), entries: new Map(), available: true, requests: 0 };
  t.mock.method(global, 'fetch', async (url, options) => {
    if (provider && new URL(url).hostname !== 'quota.test') return provider(url, options);
    assert.equal(String(url), 'https://quota.test/');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    state.requests++;
    if (!state.available) return new Response(null, { status: 503 });
    const [cmd, script, keyCount, key, perMinute, perDay, id, action] = JSON.parse(options.body);
    assert.equal(cmd, 'EVAL');
    assert.equal(keyCount, 1);
    assert.match(script, /redis\.call\('TIME'\)/);
    assert.ok(['check', 'reserve'].includes(action));
    let rows = (state.entries.get(key) || []).filter(row => row.at > state.now - day);
    let next = state.now;
    for (const [interval, max] of [[minute, perMinute], [day, perDay]]) {
      const inWindow = rows.filter(row => row.at > state.now - interval);
      if (inWindow.length >= max) next = Math.max(next, inWindow[inWindow.length - max].at + interval);
    }
    if (next > state.now) return Response.json({result: [0, Math.ceil((next - state.now) / 1000)]});
    if (action === 'reserve') rows = [...rows, {at: state.now, id}];
    state.entries.set(key, rows);
    return Response.json({result: [1, 0]});
  });
  settings(t, {
    RATE_REDIS_REST_URL: 'https://quota.test', RATE_REDIS_REST_TOKEN: 'test-only',
    RATE_PUBLIC_PER_MINUTE: '5', RATE_PUBLIC_PER_DAY: '30', APP_AI_MODE: 'live',
  });
  return state;
}

test('public preview instances share 5/min and 30/day across restarts, local testing leaves public slots intact', async t => {
  await localDev(t);
  const remote = redisService(t);
  await reserveProviderAttempt();
  assert.equal(remote.requests, 0);
  process.env.VERCEL_ENV = 'preview';
  // Distinct route bundles/instances point to one independently managed database.
  const instances = Array.from({length: 2}, () => { delete require.cache[quotaPath]; return require(quotaPath); });
  let dispatched = 0;
  const call = async inst => { await inst.checkProviderAvailability(); await inst.reserveProviderAttempt(); dispatched++; };
  for (let i = 0; i < 4; i++) await call(instances[0]);
  const outcomes = await Promise.allSettled(instances.map(call));
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(result => result.status === 'rejected').reason.status, 429);
  assert.equal(dispatched, 5);
  delete require.cache[quotaPath];
  const restarted = require(quotaPath);
  const start = remote.now;
  for (let i = 0; i < 25; i++) { remote.now = start + (i + 1) * minute; await call(restarted); }
  await assert.rejects(call(restarted), error => error.status === 429);
  assert.equal(dispatched, 30);
  remote.now = start + day;
  await call(restarted);
  remote.available = false;
  await assert.rejects(call(restarted), error => error.status === 503);
  assert.equal(dispatched, 31);
});

test('fixture, disabled and invalid configurations do not access the store; missing public store fails closed', async t => {
  const remote = redisService(t);
  settings(t, { APP_RATE_PROFILE: 'public' });
  process.env.APP_AI_MODE = 'fixture';
  await reserveProviderAttempt();
  process.env.APP_AI_MODE = 'live';
  process.env.RATE_PUBLIC_PER_MINUTE = '0';
  await assert.rejects(reserveProviderAttempt(), quotaDenied(429));
  process.env.RATE_PUBLIC_PER_MINUTE = 'unknown';
  await assert.rejects(reserveProviderAttempt(), quotaDenied(503));
  process.env.RATE_PUBLIC_PER_MINUTE = '5';
  delete process.env.RATE_REDIS_REST_TOKEN;
  await assert.rejects(checkProviderAvailability(), quotaDenied(503));
  assert.equal(remote.requests, 0);
});

for (const profile of ['local', 'public']) {
  test(`${profile} budget counts real summary and STT route dispatches in one bucket`, async t => {
    await localDev(t);
    const calls = { iam: 0, summary: 0, speech: 0 };
    const provider = async (url, init) => {
      const endpoint = new URL(url);
      if (endpoint.hostname === 'iam.cloud.ibm.com') {
        calls.iam++;
        return Response.json({access_token: 'mock-token', expires_in: 3600});
      }
      if (endpoint.hostname === 'chat.test') {
        assert.equal(endpoint.pathname, '/ml/v1/text/chat');
        calls.summary++;
        const note = JSON.parse(init.body).messages.at(-1).content;
        return Response.json({choices: [{message: {
          content: JSON.stringify({practiceTopics: [note], coachReminders: []}),
        }}]});
      }
      assert.equal(endpoint.hostname, 'speech.test');
      assert.equal(endpoint.pathname, '/v1/recognize');
      calls.speech++;
      return Response.json({results: [{ alternatives: [{ transcript: 'Mock transcript.' }] }]});
    };
    const remote = redisService(t, provider);
    const start = remote.now;
    t.mock.method(Date, 'now', () => remote.now);
    settings(t, {
      WATSONX_APIKEY: 'dummy-chat-' + profile, WATSONX_MODEL_ID: 'dummy-model',
      WATSONX_PROJECT_ID: 'dummy-project', WATSONX_URL: 'https://chat.test',
      IBM_STT_APIKEY: 'dummy-speech-' + profile, IBM_STT_URL: 'https://speech.test',
      VERCEL_ENV: profile === 'public' ? 'preview' : undefined,
    });

    const summary = require('../src/app/api/notes/summarize/route');
    const speech = require('../src/app/api/voice/transcribe/route');
    const { encodePcmWav } = require('../src/lib/pcmWav');
    let ordinal = 0;
    async function action(expected, expectedWait) {
      ordinal++;
      // Direct simulated browser requests intentionally have no shared private cache.
      const route = ordinal % 2 ? summary : speech;
      const voice = route === speech;
      const response = await route.POST(new Request('http://localhost/api/' + (voice ? 'voice/transcribe' : 'notes/summarize'), {
        method: 'POST',
        headers: { 'content-type': voice ? 'audio/wav' : 'application/json' },
        body: voice ? encodePcmWav(new Int16Array([ordinal, 0, 50]), 16000)
          : JSON.stringify({text: 'Practice footwork drill ' + ordinal + '.'}),
      }));
      const body = await response.json();
      assert.equal(response.status, expected, JSON.stringify(body));
      if (expectedWait !== undefined) {
        assert.equal(body.error.code, 'RATE_LIMITED');
        assert.equal(response.headers.get('Retry-After'), String(expectedWait));
      }
    }

    const perMinute = profile === 'public' ? 5 : 20;
    const perDay = profile === 'public' ? 30 : 120;
    for (let i = 0; i < perMinute; i++) await action(200);
    await action(429, 60);
    assert.equal(calls.summary + calls.speech, perMinute);
    for (let i = 0; i < perDay - perMinute; i++) {
      remote.now += minute;
      await action(200);
    }
    await action(429, Math.ceil((start + day - remote.now) / 1000));
    assert.equal(calls.summary + calls.speech, perDay);
    assert.ok(calls.summary && calls.speech && calls.iam);
    remote.now = start + day;
    await action(200);
    assert.equal(calls.summary + calls.speech, perDay + 1);

    if (profile === 'public') remote.available = false;
    else process.env.RATE_LOCAL_STORE_DIR = activeConfig().storeFile; // file where a directory is needed
    await action(503);
    assert.equal(calls.summary + calls.speech, perDay + 1);
  });
}
