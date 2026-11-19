const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { setImmediate: tick } = require('node:timers/promises');
const { enableReferenceClock } = require('../src/lib/clock');
const { newCaptureDraft, captureOriginal, canCapture, captureErrors, readSummary } = require('../src/lib/noteCapture');

const lesson = { id: 'first', date: '2026-11-17', time: '10:00', timezone: 'America/Chicago', status: 'completed', coach: 'Morgan', location: 'North' };
enableReferenceClock(new Date('2026-11-18T18:00:00Z'));

test('lesson identity and canonical source text survive date selection, voice and summary review', () => {
  const draft = newCaptureDraft('capture-12345678', 'first', '/lessons/first');
  draft.originalText = 'My practice.\nMy coach said to move beside my partner.';
  draft.acceptedTranscript = 'My voice wording.';
  assert.equal(captureOriginal(draft), draft.originalText + '\n\n' + draft.acceptedTranscript);
  assert.equal(canCapture(lesson), true);
  assert.equal(canCapture({ ...lesson, status: 'scheduled' }), true);
  for (const invalid of [undefined, { ...lesson, status: 'cancelled' }, { ...lesson, date: '2026-12-01' }]) {
    assert.deepEqual(captureErrors(draft, invalid), ['Choose a lesson date and time.']);
  }
  assert.deepEqual(captureErrors({ ...draft, originalText: ' ', acceptedTranscript: '', step: 'summary' }, lesson), ['Add lesson notes before saving.']);
  assert.deepEqual(captureErrors({ ...draft, acceptedTranscript: ' ', step: 'transcript' }, lesson), ['Enter a transcript or re-record.']);
  assert.deepEqual(readSummary({ practiceTopics: ['One', 'Two'], coachReminders: [] }),
    { editedPracticeTopics: 'One\nTwo', editedCoachReminders: '' });
  assert.throws(() => readSummary({ practiceTopics: 'One', coachReminders: [] }));
});

test('commit validates the current lesson, assigns topic IDs, keeps manual notes unbounded and deduplicates retries', async t => {
  const db = require('../src/lib/db');
  const { commitCapturedNote } = require('../src/lib/captureStorage');
  const stores = { lessons: new Map([[lesson.id, lesson]]), lessonNotes: new Map(), workingState: new Map() };
  t.mock.method(db, 'getDB', async () => ({ transaction: () => ({
    objectStore: name => ({ get: key => stores[name].get(key), put: row => stores[name].set(row.id, row), delete: key => stores[name].delete(key) }),
    done: Promise.resolve()
  }) }));
  const draft = newCaptureDraft('capture-12345678', 'first', '/notes');
  draft.originalText = 'A short serve. ' + 'x'.repeat(21000);
  draft.editedPracticeTopics = 'Private draft summary';
  draft.editedCoachReminders = 'Draft cue';
  stores.workingState.set(draft.id, draft);
  const first = await commitCapturedNote(draft, false);
  const note = stores.lessonNotes.get(first);
  assert.equal(note.practiceTopics, '');
  assert.equal(note.coachReminders, '');
  assert.equal(note.originalText, draft.originalText);
  assert.ok(note.topicIds.includes('topic-shortserve'));
  assert.equal(stores.workingState.size, 0);
  assert.equal(await commitCapturedNote(draft, false), first);
  assert.equal(stores.lessonNotes.size, 1);
  await commitCapturedNote({ ...draft, id: 'capture-second' }, true);
  assert.equal(stores.lessonNotes.size, 2);
  stores.lessons.set('first', { ...lesson, status: 'cancelled' });
  await assert.rejects(() => commitCapturedNote({ ...draft, id: 'capture-invalid' }, false), /Choose a lesson/);
  assert.equal(stores.lessonNotes.size, 2);
});

// Exercise the actual page handlers with controlled storage and delayed service responses.
function capturePage(initial, { fetcher, commit } = {}) {
  const data = { current: initial };
  const left = [];
  const hooks = [];
  let index = 0;
  let effects = [];
  const CaptureRecording = () => null;
  const DatePicker = () => null;
  const update = (patch, dirty = true) => { data.current = { ...data.current, ...patch, dirty: data.current.dirty || dirty }; };
  const React = {
    useState(defaultValue) {
      const pos = index++;
      if (!(pos in hooks)) hooks[pos] = defaultValue;
      return [hooks[pos], next => { hooks[pos] = typeof next === 'function' ? next(hooks[pos]) : next; }];
    },
    useRef(value) { const pos = index++; return hooks[pos] || (hooks[pos] = { current: value }); },
    useEffect(effect, deps) {
      const pos = index++;
      if (!hooks[pos] || deps.some((v, i) => !Object.is(v, hooks[pos][i]))) { hooks[pos] = deps; effects.push(effect); }
    }
  };
  const imports = {
    react: React, '@/components/DatePicker': DatePicker, '@/components/CaptureRecording': CaptureRecording,
    '@/components/useNoteCaptureDraft': { useNoteCaptureDraft: () => ({
      draft: data.current, data, update, writes: { current: Promise.resolve() }, leave: route => left.push(route), warning: '',
      discard: async route => left.push(route)
    }) },
    '@/lib/db': { getAllLessons: async () => [lesson, { ...lesson, id: 'second', time: '18:00' }], getLesson: async id => id === 'first' ? lesson : undefined },
    '@/lib/captureStorage': { CaptureLessonChanged: class extends Error {}, commitCapturedNote: commit || (async () => 'saved') }
  };
  const oldLoad = Module._load;
  const file = require.resolve('../src/app/notes/new/page.tsx');
  delete require.cache[file];
  let Page;
  try {
    Module._load = function(name, parent, ...rest) { return parent?.filename === file && name in imports ? imports[name] : oldLoad.call(this, name, parent, ...rest); };
    Page = require(file).default;
  } finally { Module._load = oldLoad; }
  const string = node => Array.isArray(node) ? node.map(string).join('') : typeof node === 'string' ? node : node?.props ? string(node.props.children) : '';
  function render() {
    index = 0; effects = [];
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node); visit(node.props.children);
    }
    visit(Page()); const queue = effects; effects = []; queue.forEach(run => run()); return nodes;
  }
  const button = name => {
    const item = render().find(n => n.type === 'button' && string(n) === name);
    assert.ok(item, name); return item.props.onClick();
  };
  const input = (id, value) => render().find(n => n.props.id === id).props.onChange({ target: { value } });
  return { data, left, render, button, input, string, CaptureRecording, DatePicker, fetcher };
}

test('re-record and Cancel keep the edited transcript; a replacement is accepted only on success', async () => {
  const draft = { ...newCaptureDraft('capture-test1234', 'first', '/lessons/first'), step: 'transcript', originalText: 'Written.', acceptedTranscript: 'Edited voice.' };
  const page = capturePage(draft);
  page.render(); await tick();
  await page.button('Re-record');
  let recorder = page.render().find(n => n.type === page.CaptureRecording);
  assert.ok(recorder);
  recorder.props.onCancel();
  assert.equal(page.data.current.step, 'transcript');
  assert.equal(page.data.current.acceptedTranscript, 'Edited voice.');
  await page.button('Re-record');
  recorder = page.render().find(n => n.type === page.CaptureRecording);
  recorder.props.onTranscript('Replacement.', true);
  assert.equal(captureOriginal(page.data.current), 'Written.\n\nReplacement.');
  assert.equal(page.data.current.transcriptionFixture, true);
  page.button('Cancel note'); page.button('Keep editing');
  assert.equal(page.data.current.acceptedTranscript, 'Replacement.');
  page.button('Cancel note'); await page.button('Discard note');
  assert.deepEqual(page.left, ['/lessons/first']);
});

test('editing during a pending summary drops late data; failed save retains the editable draft and unlocks retry', async t => {
  const draft = { ...newCaptureDraft('capture-test1234', 'first', '/notes'), originalText: 'Footwork' };
  let resolveResponse, fail = true;
  const response = new Promise(resolve => { resolveResponse = resolve; });
  const before = global.window;
  global.window = { setTimeout };
  t.after(() => { if (before === undefined) delete global.window; else global.window = before; });
  t.mock.method(global, 'fetch', async () => response);
  const page = capturePage(draft, { commit: async () => { if (fail) throw Error('storage'); return 'saved'; } });
  page.render(); await tick();
  const pending = page.button('Generate AI summary');
  await tick();
  page.input('capture-text', 'A different practice');
  resolveResponse({ ok: true, json: async () => ({ practiceTopics: ['Old result'], coachReminders: [] }) });
  await pending;
  assert.equal(page.data.current.step, 'capture');
  assert.equal(page.data.current.editedPracticeTopics, '');
  await page.button('Save without AI summary');
  assert.ok(page.render().some(n => page.string(n).includes('Retry saving.')));
  assert.equal(page.data.current.originalText, 'A different practice');
  fail = false;
  await page.button('Save without AI summary');
  assert.deepEqual(page.left, ['/notes/saved?from=%2Fnotes']);
});


test('browser Back offers a dirty draft, refresh resumes the same step, and confirmed discard clears browser and IDB copies', async t => {
  const sessions = new Map(), persisted = new Map(), replaced = [], listeners = new Map();
  let backRequests = 0, discardFails = false;
  const origin = '/calendar?date=2026-11-17';
  const initialHref = 'http://localhost/notes/new?from=' + encodeURIComponent(origin);
  const entries = [{ state: null, url: 'http://localhost' + origin }, { state: null, url: initialHref }];
  let pos = 1;
  const w = { location: { href: initialHref }, crypto: { randomUUID: () => 'fixed-12345678' },
    addEventListener: (k, f) => listeners.set(k, f), removeEventListener: (k, f) => { if (listeners.get(k) === f) listeners.delete(k); } };
  const h = {
    get state() { return entries[pos].state; },
    replaceState(state, title, url) { entries[pos] = { state, url: String(url) }; w.location.href = String(url); },
    pushState(state, title, url) { entries.splice(pos + 1); entries.push({ state, url: String(url) }); pos++; w.location.href = String(url); },
    back() { if (pos > 0) { pos--; w.location.href = entries[pos].url; listeners.get('popstate')?.({ state: entries[pos].state, stopImmediatePropagation() {} }); } }
  };
  const ss = { getItem: k => sessions.get(k) || null, setItem: (k, v) => sessions.set(k, v), removeItem: k => sessions.delete(k) };
  for (const [k, v] of Object.entries({ window: w, document: { addEventListener() {}, removeEventListener() {} }, history: h, sessionStorage: ss })) {
    const previous = Object.getOwnPropertyDescriptor(global, k);
    Object.defineProperty(global, k, { configurable: true, value: v });
    t.after(() => { if (previous) Object.defineProperty(global, k, previous); else delete global[k]; });
  }
  const db = { getWorkingState: async k => persisted.get(k), saveWorkingState: async d => persisted.set(d.id, d), deleteWorkingState: async k => {
    if (discardFails) throw Error('storage unavailable'); persisted.delete(k);
  } };
  function mount() {
    let slots = [], counter = 0, queued = [], cleanups = [];
    const React = { useCallback: f => f,
      useState(v) { const i = counter++; if (!(i in slots)) slots[i] = v; return [slots[i], next => { slots[i] = next; }]; },
      useRef(v) { const i = counter++; return slots[i] || (slots[i] = { current: v }); },
      useEffect(fn) { const i = counter++; if (!(i in slots)) { slots[i] = true; queued.push(fn); } }
    };
    const file = require.resolve('../src/components/useNoteCaptureDraft');
    delete require.cache[file]; const actual = Module._load;
    let useDraft;
    try {
      Module._load = function(k, parent, ...args) {
        if (parent?.filename === file) {
          if (k === 'react') return React;
          if (k === '@/lib/db') return db;
          if (k === 'next/navigation') return { useRouter: () => ({ replace: dest => replaced.push(dest) }) };
        }
        return actual.call(this, k, parent, ...args);
      };
      useDraft = require(file).useNoteCaptureDraft;
    } finally { Module._load = actual; }
    return { render() {
      counter = 0; queued = [];
      const result = useDraft(() => { backRequests++; }); queued.forEach(f => cleanups.push(f())); return result;
    }, unmount() { cleanups.forEach(f => f?.()); } };
  }
  let ui = mount(); ui.render(); await tick();
  let draft = ui.render(); const id = draft.data.current.id;
  assert.equal(draft.data.current.entryContext, origin);
  draft.update({ originalText: 'Type then speak', acceptedTranscript: 'Original memo', step: 'transcript' });
  await draft.writes.current;
  h.back(); assert.equal(backRequests, 1); assert.equal(h.state.captureMark, 'guard');
  assert.equal(draft.data.current.acceptedTranscript, 'Original memo');
  ui.unmount(); sessions.clear(); // Refresh exercises the IndexedDB copy.
  ui = mount(); ui.render(); await tick(); draft = ui.render();
  assert.equal(draft.data.current.id, id); assert.equal(draft.data.current.step, 'transcript');
  assert.equal(draft.data.current.dirty, true);
  discardFails = true;
  await assert.rejects(() => draft.discard(origin));
  assert.equal(persisted.has(id), true); assert.deepEqual(replaced, []);
  discardFails = false;
  await draft.discard(origin);
  assert.equal(sessions.has(id), false); assert.equal(persisted.has(id), false); assert.deepEqual(replaced, [origin]);
  ui.unmount();
});
