'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pcmClip } = require('./audio-fixtures.cjs');
const { makeWebmWithDuration } = require('./opus-fixtures.cjs');
const { MAX_AUDIO_SECONDS } = require('../src/lib/captureLimits');
const voice = require('../src/app/api/voice/transcribe/route');

function upload(bytes, mime, multipart) {
  const filename = mime === 'audio/wav' ? 'note.wav' : 'note.webm';
  const headers = { 'x-audio-duration': '10' };
  if (multipart) {
    const form = new FormData();
    form.set('audio', new Blob([bytes], { type: mime }), filename);
    form.set('duration', '10');
    return new Request('http://localhost', { method: 'POST', headers, body: form });
  }
  headers['content-type'] = mime;
  return new Request('http://localhost', { method: 'POST', headers, body: bytes });
}

for (const multipart of [false, true]) {
  const kind = multipart ? 'multipart' : 'raw';
  test(kind + ' clip with real PCM samples just below and at one minute is accepted', async () => {
    assert.equal(MAX_AUDIO_SECONDS, 60);
    for (const seconds of [60 - 1 / 8000, 60]) {
      const response = await voice.POST(upload(pcmClip(seconds), 'audio/wav', multipart));
      assert.equal(response.status, 200);
      assert.equal((await response.json()).fixture, true);
    }
  });

  test(kind + ' invalid or overlong clips reach neither the quota store nor IBM', async t => {
    t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network call'); });
    const saved = process.env.APP_AI_MODE;
    process.env.APP_AI_MODE = 'live';
    t.after(() => { process.env.APP_AI_MODE = saved; });
    for (const [bytes, mime, code] of [
      [pcmClip(60 + 1 / 8000), 'audio/wav', 'AUDIO_TOO_LONG'],
      [makeWebmWithDuration(61, { declaredSeconds: 59 }), 'audio/webm', 'AUDIO_TOO_LONG'],
      [pcmClip(2).slice(0, 45), 'audio/wav', 'INVALID_INPUT'],
    ]) {
      const response = await voice.POST(upload(bytes, mime, multipart));
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, code);
    }
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('all six features work in fixture mode without contacting any remote service', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network call'); });
  for (const [route, payload] of [
    ['notes/summarize', { text: 'I worked on doubles defence.' }],
    ['questions/suggest', { text: 'I worked on doubles defence.' }],
    ['knowledge/related', { text: 'I worked on doubles defence.' }],
    ['knowledge/check', { question: 'What is the doubles defensive formation?' }],
    ['lessons/brief', { targetDate: '2026-11-24', noteExcerpts: [{ id: 'note-1', text: 'I practised moving beside my partner.' }] }],
  ]) {
    const request = new Request('http://localhost', { method: 'POST', body: JSON.stringify(payload) });
    assert.equal((await require('../src/app/api/' + route + '/route').POST(request)).status, 200, route);
  }
  assert.equal((await voice.POST(upload(pcmClip(1), 'audio/wav', true))).status, 200);
  assert.equal(fetch.mock.callCount(), 0);
});

test('returning to a failed page waits for explicit retry; changed input can run', async t => {
  const { requestPageAi } = require('../src/lib/page-ai-request');
  const signal = new AbortController().signal;
  const saved = new Map();
  const storage = { getItem: k => saved.get(k), setItem: (k,v) => saved.set(k,v), removeItem: k => saved.delete(k) };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous); else delete globalThis.sessionStorage; });
  let blocked = true;
  const network = t.mock.method(globalThis, 'fetch', async () => blocked
    ? Response.json({ error: { message: 'The request limit has been reached.' } }, { status: 429 })
    : Response.json({ focus: 'Practise the short serve.' }));
  const input = { text: 'Private practice note.' };
  await assert.rejects(requestPageAi('/api/lessons/brief', input, signal), /limit/);
  assert.ok(![...saved.keys()].join().includes(input.text));
  delete require.cache[require.resolve('../src/lib/page-ai-request')];
  const reopened = require('../src/lib/page-ai-request').requestPageAi;
  await assert.rejects(reopened('/api/lessons/brief', input, signal), /limit/);
  assert.equal(network.mock.callCount(), 1);
  blocked = false;
  assert.equal((await reopened('/api/lessons/brief', { text: 'Changed note.' }, signal)).focus, 'Practise the short serve.');
  assert.equal((await reopened('/api/lessons/brief', input, signal, true)).focus, 'Practise the short serve.');
  assert.equal(network.mock.callCount(), 3);
  assert.equal(saved.size, 0);
});
