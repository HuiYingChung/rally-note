'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('all five text features work in fixture mode without contacting any remote service', async t => {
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
    ? Response.json({ error: { message: 'RallyNote’s AI is busy. Please try again in about 1 minute.' } },
      { status: 429, headers: { 'Retry-After': '60' } })
    : Response.json({ focus: 'Practise the short serve.' }));
  const input = { text: 'Private practice note.' };
  await assert.rejects(requestPageAi('/api/lessons/brief', input, signal), /try again in about 1 minute/);
  assert.ok(![...saved.keys()].join().includes(input.text));
  delete require.cache[require.resolve('../src/lib/page-ai-request')];
  const reopened = require('../src/lib/page-ai-request').requestPageAi;
  await assert.rejects(reopened('/api/lessons/brief', input, signal), /busy the last time you tried/);
  assert.equal(network.mock.callCount(), 1);
  blocked = false;
  assert.equal((await reopened('/api/lessons/brief', { text: 'Changed note.' }, signal)).focus, 'Practise the short serve.');
  assert.equal((await reopened('/api/lessons/brief', input, signal, true)).focus, 'Practise the short serve.');
  assert.equal(network.mock.callCount(), 3);
  assert.equal(saved.size, 0);
});
