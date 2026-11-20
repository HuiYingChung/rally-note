const test = require('node:test');
const assert = require('node:assert/strict');
const { safeReturn, withReturn, retryFailedPage } = require('../src/lib/navigation');
const summary = require('../src/app/api/notes/summarize/route');
const voice = require('../src/app/api/voice/transcribe/route');
const { MAX_NOTE_CHARS } = require('../src/lib/captureLimits');
const json = data => new Request('http://localhost', {method: 'POST', body: JSON.stringify(data)});
test('nested navigation preserves both the original topic and its note', () => {
  const topic = '/topics/topic-doublesdefence?from=%2Fnotes';
  const note = withReturn('/notes/n1', topic);
  const concept = withReturn('/notes/n1/concept', note);
  const previous = path => new URL(path, 'http://localhost').searchParams.get('from');
  assert.equal(previous(concept), note);
  assert.equal(previous(previous(concept)), topic);
  for (const input of ['javascript:alert(1)', '//outside.example', '/api/questions/suggest', '/notes/../../outside']) assert.equal(safeReturn(input, '/calendar'), '/calendar');
});
test('a server error retries with a new document, and a client error resets its boundary', () => {
  const attempts = [];
  const reset = () => attempts.push('reset');
  const reload = () => attempts.push('reload');
  retryFailedPage({ digest: 'server-digest' }, reset, reload);
  retryFailedPage({}, reset, reload);
  assert.deepEqual(attempts, ['reload', 'reset']);
});
test('summary fixture separates two original observations and quotes only supplied wording', async () => {
  const text = 'We practiced net shots. My coach asked me to soften my grip.';
  const data = await (await summary.POST(json({text}))).json();
  assert.deepEqual(data, {practiceTopics:['We practiced net shots.'], coachReminders:['My coach asked me to soften my grip.']});
  assert.deepEqual((await (await summary.POST(json({text: 'I practiced a lift.'}))).json()).coachReminders, []);
});
test('summary rejects malformed, blank and oversized input before returning a fixture', async () => {
  for (const input of [{}, {text: ' '}, {text: 123}, []]) assert.equal((await summary.POST(json(input))).status, 400);
  assert.equal((await summary.POST(json({text: 'a'.repeat(MAX_NOTE_CHARS+1)}))).status, 413);
});
test('voice endpoint requires audio, preserves the fixture distinction, and bounds payloads', async () => {
  const send = (body, headers) => voice.POST(new Request('http://localhost', {method:'POST', body, headers}));
  assert.equal((await send(new FormData())).status, 400);
  assert.equal((await send('word', {'content-type':'text/plain'})).status, 415);
  assert.equal((await send('x', {'content-type':'audio/webm','content-length':'1000000000'})).status, 413);
  const { pcmClip } = require('./audio-fixtures.cjs');
  const form = new FormData();
  form.set('audio', new Blob([pcmClip(1)], { type: 'audio/wav' }), 'recording.wav');
  const response = await send(form);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).fixture, true);
});
