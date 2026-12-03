const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { setImmediate: tick } = require('node:timers/promises');
const { toLocalDate } = require('../src/lib/clock');
const { newCaptureDraft, captureOriginal, canCapture, captureErrors, readSummary, LESSON_SELECTION_MESSAGE } = require('../src/lib/noteCapture');

const twoDaysMs = 2 * 24 * 60 * 60 * 1000;
const lesson = { id: 'first', date: toLocalDate(new Date(Date.now() - twoDaysMs)), time: '10:00', timezone: 'America/Chicago', status: 'completed', coach: 'Morgan', location: 'North' };

test('lesson identity and canonical source text survive date selection and summary review', () => {
  const draft = newCaptureDraft('capture-12345678', 'first', '/lessons/first');
  draft.originalText = 'My practice.\nMy coach said to move beside my partner.';
  draft.acceptedTranscript = 'My voice wording.';
  assert.equal(captureOriginal(draft), draft.originalText + '\n\n' + draft.acceptedTranscript);
  assert.equal(canCapture(lesson), true);
  assert.equal(canCapture({ ...lesson, status: 'scheduled' }), true);
  const futureDate = toLocalDate(new Date(Date.now() + twoDaysMs));
  for (const invalid of [undefined, { ...lesson, status: 'cancelled' }, { ...lesson, date: futureDate }]) {
    assert.deepEqual(captureErrors(draft, invalid), [LESSON_SELECTION_MESSAGE]);
  }
  assert.deepEqual(captureErrors({ ...draft, originalText: ' ', acceptedTranscript: '', step: 'summary' }, lesson), ['Add lesson notes before saving.']);
  assert.deepEqual(readSummary({ practiceTopics: ['One', 'Two'], coachReminders: [] }),
    { editedPracticeTopics: 'One\nTwo', editedCoachReminders: '' });
  assert.throws(() => readSummary({ practiceTopics: 'One', coachReminders: [] }));
});

test('commit validates the current lesson, assigns topic IDs, keeps manual notes unbounded and deduplicates retries', async t => {
  const db = require('../src/lib/db');
  const { commitCapturedNote } = require('../src/lib/captureStorage');
  const stores = { appMeta: new Map(), lessons: new Map([[lesson.id, lesson]]), lessonNotes: new Map(), workingState: new Map() };
  t.mock.method(db, 'getDB', async () => ({ transaction: () => ({
    objectStore: name => ({ get: key => stores[name].get(key), put: row => stores[name].set(row.id, row), delete: key => stores[name].delete(key) }),
    done: Promise.resolve()
  }) }));
  const draft = newCaptureDraft('capture-12345678', 'first', '/notes');
  draft.originalText = 'A short serve. ' + 'x'.repeat(21000);
  draft.editedPracticeTopics = 'Private draft summary';
  draft.editedCoachReminders = 'Draft cue';
  stores.workingState.set(draft.id, { ...draft, chatFinished: true });
  await assert.rejects(() => commitCapturedNote(draft, false), /finished in another tab/);
  assert.equal(stores.lessonNotes.size, 0);
  stores.workingState.set(draft.id, draft);
  const first = await commitCapturedNote(draft, false);
  const note = stores.lessonNotes.get(first);
  assert.equal(note.practiceTopics, '');
  assert.equal(note.coachReminders, '');
  assert.equal(note.originalText, draft.originalText);
  assert.ok(note.topicIds.includes('topic-shortserve'));
  assert.equal(stores.workingState.size, 0);
  assert.equal(await commitCapturedNote({ ...draft, originalText: 'Stale text from another tab.' }, false), first);
  assert.equal(stores.lessonNotes.get(first).originalText, draft.originalText);
  assert.equal(stores.lessonNotes.size, 1);
  await commitCapturedNote({ ...draft, id: 'capture-second' }, true);
  assert.equal(stores.lessonNotes.size, 2);
  stores.lessons.set('first', { ...lesson, status: 'cancelled' });
  await assert.rejects(() => commitCapturedNote({ ...draft, id: 'capture-invalid' }, false), /selected lesson is unavailable/);
  assert.equal(stores.lessonNotes.size, 2);
});

test('standalone and inline-lesson captures retain their date, reviewed sources and only selected advice', async t => {
  const { commitCapturedNote } = require('../src/lib/captureStorage');
  const db = require('./memory-database.cjs').database({ lessons: [], lessonNotes: [], workingState: [] });
  t.mock.method(require('../src/lib/db'), 'getDB', async () => db);
  const draft = { ...newCaptureDraft('capture-alone', '', '/notes'), selectedDay: lesson.date,
    originalText: 'I worked on the backhand.', editedPracticeTopics: 'Backhand',
    editedCoachReminders: 'Turn sooner', aiSuggestions: ['First drill', 'Second drill'], includedSuggestions: ['Second drill'] };
  const id = await commitCapturedNote(draft, true);
  const saved = db.state.lessonNotes.get(id);
  assert.equal(saved.lessonId, '');
  assert.equal(saved.date, lesson.date);
  assert.deepEqual(saved.aiSuggestions, ['Second drill']);
  assert.equal(saved.coachReminders, 'Turn sooner');
  assert.equal(db.state.lessons.size, 0);

  const inline = { ...draft, id: 'capture-inline', newLesson: { time: '10:00', coach: 'Morgan', location: 'North' } };
  delete inline.tieToLesson; // An older saved inline draft predates the checkbox.
  const inlineId = await commitCapturedNote(inline, false);
  const linked = db.state.lessonNotes.get(inlineId);
  assert.equal(linked.originalText, draft.originalText);
  assert.equal(db.state.lessons.get(linked.lessonId).date, lesson.date);
  assert.equal(db.state.lessons.get(linked.lessonId).status, 'completed');
  await commitCapturedNote(inline, false);
  assert.equal(db.state.lessons.size, 1);
  db.failWrite = 'lessonNotes';
  await assert.rejects(commitCapturedNote({ ...inline, id: 'capture-failed' }, false), /Write failed/);
  assert.equal(db.state.lessons.size, 1, 'A failed note cannot leave an orphan inline lesson');
  db.failWrite = '';

  await assert.rejects(commitCapturedNote({ ...inline, id: 'invalid-inline', newLesson: { ...inline.newLesson, coach: '' } }, false), /coach/);
  assert.equal(db.state.lessons.size, 1);
});

test('a pending lesson tie blocks a standalone save until the user unchecks it', async t => {
  const { commitCapturedNote } = require('../src/lib/captureStorage');
  const draft = { ...newCaptureDraft('capture-pending-tie', '', '/notes'), selectedDay: lesson.date,
    tieToLesson: true, originalText: 'I practiced backhand clears.' };
  const db = require('./memory-database.cjs').database({ lessons: [lesson], lessonNotes: [], workingState: [draft] });
  t.mock.method(require('../src/lib/db'), 'getDB', async () => db);
  assert.deepEqual(captureErrors(draft, undefined), ['Choose a lesson or add a missing lesson.']);
  await assert.rejects(commitCapturedNote(draft, false), /Choose a lesson or add a missing lesson\./);
  assert.equal(db.state.lessonNotes.size, 0);
  assert.equal(db.state.workingState.get(draft.id).tieToLesson, true);

  const id = await commitCapturedNote({ ...draft, tieToLesson: false }, false);
  const standalone = db.state.lessonNotes.get(id);
  assert.equal(standalone.lessonId, '');
  assert.equal(standalone.date, lesson.date);
  assert.equal(standalone.originalText, draft.originalText);
  assert.equal(db.state.lessons.size, 1);
});

test('a stale autosave cannot replace a completed tutor draft or revive a saved note', async t => {
  const unfinished = newCaptureDraft('capture-multi-tab', 'first', '/notes');
  const finished = { ...unfinished, chatFinished: true, originalText: 'My finished note' };
  const db = require('./memory-database.cjs').database({ workingState: [], lessonNotes: [] });
  t.mock.method(require('idb'), 'openDB', async () => db);
  const file = require.resolve('../src/lib/db');
  delete require.cache[file];
  t.after(() => { delete require.cache[file]; });
  const { saveWorkingState } = require(file);
  const [, recovered] = await Promise.all([saveWorkingState(finished), saveWorkingState(unfinished)]);
  assert.deepEqual(recovered, finished);
  assert.deepEqual(db.state.workingState.get(unfinished.id), finished);

  const edited = { ...finished, originalText: 'Edited after finishing' };
  await saveWorkingState(edited);
  assert.deepEqual(db.state.workingState.get(edited.id), edited);
  db.state.workingState.delete(edited.id);
  db.state.lessonNotes.set('note-multi-tab', { id: 'note-multi-tab', originalText: edited.originalText });
  assert.equal(await saveWorkingState(unfinished), 'saved');
  assert.equal(db.state.workingState.size, 0);
});

// Exercise the actual page handlers with controlled storage and delayed service responses.
function capturePage(initial, { fetcher, commit } = {}) {
  const data = { current: initial };
  const left = [];
  const hooks = [];
  let index = 0;
  let effects = [];
  const TutorChat = () => null;
  const DatePicker = () => null;
  const LessonEntryFields = () => null;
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
    react: React, '@/components/DatePicker': DatePicker, '@/components/TutorChat': TutorChat,
    '@/components/LessonEntryFields': LessonEntryFields,
    '@/components/useNoteCaptureDraft': { useNoteCaptureDraft: () => ({
      draft: data.current, data, update, writes: { current: Promise.resolve() }, leave: route => left.push(route), warning: '',
      discard: async route => left.push(route)
    }) },
    '@/lib/db': { getAllLessons: async () => [lesson, { ...lesson, id: 'second', time: '18:00' }], getLesson: async id => id === 'first' ? lesson : undefined },
    '@/lib/captureStorage': { CaptureDraftChanged: class extends Error {}, CaptureLessonChanged: class extends Error {}, commitCapturedNote: commit || (async () => 'saved') }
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
  return { data, left, render, button, input, string, TutorChat, DatePicker, LessonEntryFields, fetcher };
}

test('unchecking a restored inline lesson keeps the note and date and closes the lesson fields', async () => {
  const draft = { ...newCaptureDraft('capture-old-inline', '', '/notes'), originalText: 'My backhand practice',
    selectedDay: lesson.date, newLesson: { time: '09:00', coach: 'Sam', location: 'South' } };
  delete draft.tieToLesson;
  let saved;
  const page = capturePage(draft, { commit: async current => { saved = current; return 'saved'; } });
  page.render(); await tick();
  const checkbox = () => page.render().find(node => node.type === 'input' && node.props.type === 'checkbox');
  assert.equal(checkbox().props.checked, true);
  const lessonFields = () => page.render().find(node => node.type === page.LessonEntryFields);
  assert.equal(lessonFields().props.time, '09:00');
  assert.equal(lessonFields().props.coach, 'Sam');
  assert.equal(lessonFields().props.location, 'South');
  checkbox().props.onChange({ target: { checked: false }, currentTarget: { checked: false } });
  assert.equal(checkbox().props.checked, false);
  assert.ok(!lessonFields());
  await page.button('Save');
  assert.equal(saved.tieToLesson, false);
  assert.ok(!saved.newLesson && !saved.chosenLessonId);
  assert.equal(saved.selectedDay, lesson.date);
  assert.equal(saved.originalText, draft.originalText);
});

test('unfinished tutor chats resume per lesson; finishing closes chat for the whole editable note', async () => {
  const draft = newCaptureDraft('capture-test1234', 'first', '/lessons/first');
  delete draft.tieToLesson; // Previously saved lesson-bound drafts must still open with their lesson selected.
  draft.originalText = 'I worked on my serve today.';
  const page = capturePage(draft);
  page.render(); await tick();
  assert.equal(page.render().find(node => node.type === 'input' && node.props.type === 'checkbox').props.checked, true);
  // Chat button is visible on the capture step.
  const chatButtonLabel = 'Chat with your AI tutor (optional)';
  const resumeButtonLabel = 'Resume chat';
  const chatButton = page.render().find(n => n.type === 'button' && page.string(n) === chatButtonLabel);
  assert.ok(chatButton, 'Chat with your AI tutor button present');
  // No TutorChat component rendered yet.
  assert.ok(!page.render().find(n => n.type === page.TutorChat), 'TutorChat not shown before open');
  // Click opens the chat.
  chatButton.props.onClick();
  const chat = page.render().find(n => n.type === page.TutorChat);
  assert.ok(chat, 'TutorChat shown after open');
  // Existing text passed as existingText prop.
  assert.equal(chat.props.existingText, 'I worked on my serve today.');
  const history = [
    { role: 'tutor', content: "Hi! What's one moment from this lesson you'd like to talk through?" },
    { role: 'learner', content: 'I struggled with low serve placement.' },
    { role: 'tutor', content: 'What did you notice?' },
  ];
  chat.props.onChange({ chatHistory: history, chatRoundCount: 1, chatComposer: 'unsent text' });
  // Cancel closes and preserves both the existing note and unfinished chat.
  chat.props.onCancel();
  assert.ok(!page.render().find(n => n.type === page.TutorChat), 'TutorChat closed after cancel');
  assert.equal(page.data.current.originalText, 'I worked on my serve today.', 'draft text preserved after cancel');
  await page.button(resumeButtonLabel);
  const resumed = page.render().find(n => n.type === page.TutorChat);
  assert.deepEqual(resumed.props.history, history);
  assert.equal(resumed.props.roundCount, 1);
  assert.equal(resumed.props.composer, 'unsent text');
  assert.equal(resumed.props.reducedMotion, false, 'reducedMotion prop forwarded');
  const chooseTime = lessonId => page.render().find(n => n.props.name === 'capture-lesson' && n.props.value === lessonId).props.onChange();
  resumed.props.onCancel();
  chooseTime('second');
  await page.button(chatButtonLabel);
  const otherSession = page.render().find(n => n.type === page.TutorChat);
  assert.deepEqual(otherSession.props.history, []);
  assert.equal(otherSession.props.composer, '');
  assert.equal(otherSession.props.roundCount, 0);
  otherSession.props.onCancel();
  chooseTime('first');
  await page.button(resumeButtonLabel);
  const originalSession = page.render().find(n => n.type === page.TutorChat);
  assert.deepEqual(originalSession.props.history, history);
  assert.equal(originalSession.props.roundCount, 1);
  assert.equal(originalSession.props.composer, 'unsent text');

  const generated = 'My low serves landed wide. Next lesson I want to practise aiming closer to the line.';
  originalSession.props.onFinish(generated, history, 1, readSummary({ practiceTopics: [generated], coachReminders: [], aiSuggestions: ['Slow down.'] }));
  assert.equal(page.data.current.step, 'summary');
  assert.deepEqual(page.data.current.includedSuggestions, []);
  const hasChatEntry = editor => editor.render().some(n => n.type === 'button' && [chatButtonLabel, resumeButtonLabel].includes(editor.string(n)));
  assert.equal(page.data.current.originalText, generated);
  assert.equal(page.data.current.chatFinished, true);
  assert.equal(hasChatEntry(page), false);
  chatButton.props.onClick(); // A reference held before Finish must also respect the completion guard.
  assert.ok(!page.render().some(n => n.type === page.TutorChat));
  chooseTime('second');
  assert.equal(hasChatEntry(page), false, 'a different lesson cannot reopen a finished note');
  chooseTime('first');
  assert.equal(hasChatEntry(page), false);

  let savedText;
  const restored = capturePage(structuredClone(page.data.current), {
    commit: async current => { savedText = captureOriginal(current); return 'saved'; }
  });
  restored.render(); await tick();
  assert.equal(hasChatEntry(restored), false);
  const edited = generated + ' I will slow the swing down.';
  restored.input('capture-text', edited);
  assert.equal(hasChatEntry(restored), false);
  await restored.button('Save');
  assert.equal(savedText, edited);
});

test('restored written and transcribed words can be edited and saved in the standard note field', async () => {
  const draft = newCaptureDraft('capture-test-legacy', 'first', '/lessons/first');
  draft.originalText = 'Written.\n\nTranscribed voice.';
  let savedText;
  const page = capturePage(draft, { commit: async current => { savedText = captureOriginal(current); return 'saved'; } });
  page.render(); await tick();
  assert.equal(page.render().find(n => n.props.id === 'capture-text').props.value, draft.originalText);
  page.input('capture-text', draft.originalText + ' Edited.');
  await page.button('Save');
  assert.equal(savedText, 'Written.\n\nTranscribed voice. Edited.');
  assert.deepEqual(page.left, ['/notes/saved?from=%2Flessons%2Ffirst']);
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
  await page.button('Save');
  assert.ok(page.render().some(n => page.string(n).includes('Retry saving.')));
  assert.equal(page.data.current.originalText, 'A different practice');
  fail = false;
  await page.button('Save');
  assert.deepEqual(page.left, ['/notes/saved?from=%2Fnotes']);
});


test('browser Back offers a dirty draft; refresh migrates a legacy transcript; discard clears browser and IDB copies', async t => {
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
  const db = { getNote: async () => undefined, getWorkingState: async k => persisted.get(k),
    saveWorkingState: async d => { persisted.set(d.id, d); }, deleteWorkingState: async k => {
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
          if (k === '@/components/AppNavigation') return { useAppRouter: () => ({ replace: dest => replaced.push(dest) }) };
        }
        return actual.call(this, k, parent, ...args);
      };
      useDraft = require(file).useNoteCaptureDraft;
    } finally { Module._load = actual; }
    function DraftHarness() {
      counter = 0; queued = [];
      const result = useDraft(() => { backRequests++; });
      queued.forEach(f => cleanups.push(f()));
      return result;
    }
    return { render: DraftHarness, unmount() { cleanups.forEach(f => f?.()); } };
  }
  let ui = mount(); ui.render(); await tick();
  let draft = ui.render(); const id = draft.data.current.id;
  assert.equal(draft.data.current.entryContext, origin);
  draft.update({ originalText: 'Type then speak', acceptedTranscript: 'Original memo', step: 'transcript', tieToLesson: true });
  await draft.writes.current;
  assert.equal(JSON.parse(sessions.get(id)).tieToLesson, true);
  h.back(); assert.equal(backRequests, 1); assert.equal(h.state.captureMark, 'guard');
  assert.equal(draft.data.current.acceptedTranscript, 'Original memo');
  ui.unmount(); sessions.clear(); // Refresh exercises the IndexedDB copy.
  ui = mount(); ui.render(); await tick(); draft = ui.render();
  assert.equal(draft.data.current.id, id);
  assert.equal(draft.data.current.step, 'capture');
  assert.equal(draft.data.current.originalText, 'Type then speak\n\nOriginal memo');
  assert.equal(draft.data.current.acceptedTranscript, '');
  assert.equal(draft.data.current.dirty, true);
  assert.equal(draft.data.current.tieToLesson, true);
  assert.deepEqual(captureErrors(draft.data.current, undefined), ['Choose a lesson or add a missing lesson.']);
  discardFails = true;
  await assert.rejects(() => draft.discard(origin));
  assert.equal(persisted.has(id), true); assert.deepEqual(replaced, []);
  discardFails = false;
  await draft.discard(origin);
  assert.equal(sessions.has(id), false); assert.equal(persisted.has(id), false); assert.deepEqual(replaced, [origin]);
  ui.unmount();
});
