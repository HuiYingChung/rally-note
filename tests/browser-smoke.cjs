// Run against a locally started production build with Node 22+ and a Chromium
// browser. Example: node tests/browser-smoke.cjs http://127.0.0.1:3210
// Pass --quota after the URL to verify manual saving against a local live server with exhausted quota.
// Set CHROME_PATH to use another installed Chromium executable.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { runJournalSearchCases } = require('./journal-search-browser.cjs');
const { runJournalLayoutCases } = require('./journal-layout-browser.cjs');
const { runNavigationCases } = require('./navigation-browser.cjs');
const { runJournalIntegrityCases } = require('./audit-integrity-browser.cjs');

async function chromePath() {
  const candidates = [process.env.CHROME_PATH, process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    process.platform === 'win32' && 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    process.platform === 'win32' && 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const item of candidates.filter(Boolean)) {
    if (await fs.access(item).then(() => true, () => false)) return item;
  }
  throw Error('Set CHROME_PATH to an installed Chrome, Chromium, or Edge executable.');
}

async function until(check, name, timeout = 12000) {
  const deadline = Date.now() + timeout;
  let cause;
  do {
    try { const result = await check(); if (result) return result; } catch (error) { cause = error; }
    await delay(100);
  } while (Date.now() < deadline);
  throw Error('Timed out waiting for ' + name + (cause ? ' (' + cause.message + ')' : ''));
}

async function pageDriver(wsUrl, origin) {
  const socket = new WebSocket(wsUrl);
  await once(socket, 'open');
  let sequence = 0;
  const failures = new Map();
  const heldRequests = new Map();
  const pending = new Map();
  const errors = [], blocked = [], apiRequests = [], apiResponses = [];
  function call(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const ticket = pending.get(message.id);
      pending.delete(message.id);
      if (ticket) message.error ? ticket.reject(Error(message.error.message)) : ticket.resolve(message.result);
    } else if (message.method === 'Page.javascriptDialogOpening') {
      const accept = message.params.type === 'beforeunload';
      if (!accept) errors.push('Unexpected system dialog: ' + message.params.type);
      void call('Page.handleJavaScriptDialog', { accept }).catch(error => errors.push(error.message));
    } else if (message.method === 'Network.requestWillBeSent') {
      const { request } = message.params;
      const url = new URL(request.url);
      if (url.origin === origin && url.pathname.startsWith('/api/')) apiRequests.push(url.pathname);
    } else if (message.method === 'Network.responseReceived') {
      const { type, response } = message.params;
      const url = new URL(response.url);
      if (url.origin === origin && url.pathname.startsWith('/api/')) apiResponses.push({ path: url.pathname, status: response.status });
      if (['Script', 'Stylesheet'].includes(type) && response.status >= 400) errors.push('HTTP ' + response.status + ' ' + response.url);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      errors.push(detail.exception?.description || detail.text);
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      // Navigating away can invalidate a previously paused resource request.
      const logUnexpected = error => { if (!/Invalid InterceptionId|not found/i.test(error.message)) errors.push(error.message); };
      const reqUrl = new URL(request.url);
      const isLocal = reqUrl.origin === origin;
      if (isLocal && request.method === 'POST' && (failures.has(reqUrl.pathname) || heldRequests.has(reqUrl.pathname))) {
        const failure = failures.get(reqUrl.pathname);
        const release = heldRequests.get(reqUrl.pathname);
        failures.delete(reqUrl.pathname);
        heldRequests.delete(reqUrl.pathname);
        void Promise.resolve(release).then(() => {
          if (!failure) return call('Fetch.continueRequest', { requestId });
          const error = { code: 'SERVER_ERROR', message: failure, retryable: true };
          return call('Fetch.fulfillRequest', { requestId, responseCode: 503,
            responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ error })).toString('base64'),
          });
        }).catch(logUnexpected);
      } else if (isLocal) void call('Fetch.continueRequest', { requestId }).catch(logUnexpected);
      else {
        blocked.push(request.url);
        void call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(logUnexpected);
      }
    }
  });
  await Promise.all([call('Page.enable'), call('Runtime.enable'), call('Network.enable'), call('Fetch.enable', { patterns: [{ urlPattern: 'http*' }] })]);
  async function evaluate(fn, ...args) {
    const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  const wait = (fn, ...args) => until(() => evaluate(fn, ...args), args.length ? JSON.stringify(args) : fn.toString());
  async function go(route) {
    await call('Page.navigate', { url: origin + route });
    await wait(expected => location.pathname + location.search === expected, route);
  }
  const shows = text => wait(value => document.body?.innerText.toLowerCase().includes(value.toLowerCase()), text);
  async function click(text, scope) {
    await wait((name, rowText) => {
      const root = rowText ? [...document.querySelectorAll('article, .card')].find(row => row.innerText.includes(rowText)) : document;
      const control = [...(root?.querySelectorAll('a, button, summary, label') || [])].find(el => el.innerText.trim() === name && el.getClientRects().length && !el.disabled);
      if (control) control.click();
      return !!control;
    }, text, scope);
  }
  async function field(selector, value) {
    await wait((sel, next) => {
      const el = document.querySelector(sel);
      if (!el || el.disabled) return false;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      setter.call(el, next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, selector, value);
  }
  const href = () => evaluate(() => location.pathname + location.search);
  function holdNextRequest(route) {
    const { promise, resolve } = Promise.withResolvers();
    heldRequests.set(route, promise);
    return resolve;
  }
  async function press(key, keyCode) {
    const event = { key, code: key, windowsVirtualKeyCode: keyCode };
    // Chromium generates native Enter activation from its carriage-return keypress.
    if (key === 'Enter') await call('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text: '\r' });
    else await call('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown' });
    await call('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
  }
  async function confirmAction(label, expected, action) {
    await wait(name => {
      const button = [...document.querySelectorAll('button')].find(el =>
        el.getAttribute('aria-label') === name && el.getClientRects().length && !el.disabled);
      if (button) button.click();
      return !!button;
    }, label);
    await wait((prompt, choice) => {
      const dialog = document.querySelector('dialog[open]');
      if (!dialog?.innerText.includes(prompt) || !(dialog.matches(':modal') || dialog.getAttribute('aria-modal') === 'true')) return false;
      const button = [...dialog.querySelectorAll('button')].find(el =>
        el.innerText.trim() === choice && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !el.disabled);
      if (button) button.click();
      return !!button;
    }, expected, action);
    await wait(() => !document.querySelector('dialog[open]'));
  }
  return { go, shows, click, field, evaluate, wait, href, call, press, confirmAction, close: () => socket.close(),
    errors, blocked, apiRequests, apiResponses, holdNextRequest,
    failNextRequest: (route, message) => failures.set(route, message) };
}

async function checkLessonChoice(p, { choices = false, fields = false, selected = '' } = {}) {
  await p.wait((showChoices, showFields, lessonId) => {
    const labels = [...document.querySelectorAll('label')].filter(label => label.getClientRects().length);
    const toggle = labels.find(label => label.innerText.trim() === 'Tie to a lesson')?.control;
    const options = labels.filter(label => label.control?.name === 'capture-lesson');
    const hasLegend = [...document.querySelectorAll('fieldset legend')].some(legend =>
      legend.innerText.trim() === 'Choose a lesson' && legend.getClientRects().length);
    return toggle?.type === 'checkbox' && toggle.checked === (showChoices || showFields) &&
      !!document.querySelector('button[aria-label^="Note date,"]')?.getClientRects().length &&
      hasLegend === showChoices && options.some(label => label.innerText.trim() === 'Add missing lesson') === showChoices &&
      (showChoices || options.length === 0) &&
      ['time', 'coach', 'location'].every(field => !!document.getElementById('inline-lesson-' + field)?.getClientRects().length === showFields) &&
      (!lessonId || options.some(label => label.control.value === lessonId && label.control.checked));
  }, choices, fields, selected);
}

async function enterSuggestedName(p, selector, favorite, suffix = '') {
  await p.wait(sel => {
    const field = document.querySelector(sel);
    return field?.type === 'text' && !field.readOnly && !field.disabled &&
      field.closest('.form-group').querySelectorAll('input, select').length === 1 &&
      field.getAttribute('role') === 'combobox' && !field.list;
  }, selector);
  await p.evaluate(sel => document.querySelector(sel).closest('.form-group').querySelector('button').click(), selector);
  await p.wait((sel, name) => {
    const field = document.querySelector(sel);
    const menu = document.getElementById(field.getAttribute('aria-controls'));
    const option = [...menu.querySelectorAll('[role="option"]')].find(item => item.textContent === name);
    if (!option?.getClientRects().length) return false;
    option.click();
    return true;
  }, selector, favorite);
  await p.wait((sel, name) => document.activeElement === document.querySelector(sel) &&
    document.activeElement.value === name && document.activeElement.getAttribute('aria-expanded') === 'false', selector, favorite);
  if (suffix) await p.call('Input.insertText', { text: suffix });
  await p.wait((sel, text) => document.activeElement === document.querySelector(sel) &&
    document.activeElement.value === text, selector, favorite + suffix);
}

async function chooseFavoriteTime(p, selector) {
  await p.click('Use saved times');
  await p.click('10:15 AM');
  await p.wait(sel => document.querySelector(sel)?.value === '10:15', selector);
}

async function checkSampleAction(p, visible) {
  await p.wait(show => {
    if (!document.getElementById('add-times')) return false;
    const clear = document.querySelector('button[aria-label="Clear all data"]');
    const sample = [...document.querySelectorAll('button')].find(button =>
      button.textContent.trim() === 'Use sample data' && button.getClientRects().length);
    if (!clear || !!sample !== show) return false;
    if (!sample) return true;
    const left = clear.getBoundingClientRect(), right = sample.getBoundingClientRect();
    return !sample.disabled && Math.abs(left.top - right.top) <= 1 && left.right <= right.left;
  }, visible);
}

async function checkQuestionForm(p, contextual) {
  await p.wait(withSource => {
    const field = document.querySelector('textarea[aria-label="My question"]');
    const actions = [...document.querySelectorAll('form .action-stack button')].map(button => button.innerText.trim());
    return field?.getClientRects().length && document.querySelector('h1')?.innerText === (withSource ? 'My Question' : 'Add a question') &&
      !document.querySelector('main').innerText.includes('Question for my coach') &&
      !field.form.querySelector('select, [role="combobox"]') && !/Save for|Unassigned/.test(field.form.innerText) &&
      actions.join('|') === 'Save question|Cancel';
  }, contextual);
}

async function checkSavedQuestion(p, wording, sourceNoteId) {
  await p.wait(text => location.pathname === '/questions' &&
    [...document.querySelectorAll('article h3')].some(heading => heading.textContent === text), wording);
  const records = await p.evaluate(text => new Promise((resolve, reject) => {
    const open = indexedDB.open('rally-note');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('coachQuestions').objectStore('coachQuestions').getAll();
      read.onerror = () => { db.close(); reject(read.error); };
      read.onsuccess = () => {
        db.close();
        resolve(read.result.filter(question => question.wording === text).map(question => [
          question.sourceNoteId || null, question.targetLessonId || null,
        ]));
      };
    };
  }), wording);
  assert.deepEqual(records, [[sourceNoteId || null, null]], 'question retains its source and has no lesson assignment');
}

async function saveQuestionAt(p, instant) {
  // Pin only the instant of submission, so later edits run on the normal clock.
  await p.evaluate(iso => {
    const now = Date.now;
    Date.now = () => Date.parse(iso);
    try { document.querySelector('#coach-wording').form.requestSubmit(); }
    finally { Date.now = now; }
  }, instant);
}

async function checkAskedDate(p, wording, day, label) {
  await p.wait((text, iso, display) => {
    const heading = [...document.querySelectorAll('article h3')].find(el => el.textContent === text);
    const line = heading?.nextElementSibling;
    const time = line?.querySelector('time');
    return time?.getClientRects().length && time.dateTime === iso && time.innerText === display &&
      line.innerText.trim() === 'Asked ' + display;
  }, wording, day, label);
}

async function readQuestionExample(p) {
  return p.wait(() => {
    const field = document.querySelector('#coach-wording');
    if (!field?.matches(':placeholder-shown') || field.value || document.activeElement === field) return false;
    const hint = getComputedStyle(field, '::placeholder');
    if (Number(hint.opacity) === 0 || hint.fontStyle !== 'italic' || hint.color === getComputedStyle(field).color) return false;
    const hasExampleAction = [...field.form.querySelectorAll('button, a, [role="button"]')].some(el =>
      /use example/i.test(el.textContent + ' ' + (el.getAttribute('aria-label') || '')));
    if (hasExampleAction) return false;
    return field.placeholder.startsWith('e.g. ') && field.placeholder.slice(5);
  });
}

async function checkQuestionFocus(p, wording = '') {
  await p.wait(expected => {
    const field = document.querySelector('#coach-wording');
    return field && document.activeElement === field && field.value === expected &&
      (expected !== '' || Number(getComputedStyle(field, '::placeholder').opacity) === 0);
  }, wording);
}

async function pointAtQuestion(p, touch = false) {
  const point = await p.evaluate(() => {
    const field = document.querySelector('#coach-wording');
    field.scrollIntoView({ block: 'center' });
    const box = field.getBoundingClientRect();
    return { x: box.x + 30, y: box.y + 23 };
  });
  if (touch) {
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: true });
    try {
      await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await p.call('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  } else {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await p.call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  }
}

async function checkLinkedNoteLayout(p, wording) {
  await p.wait(text => {
    const labels = [...document.querySelectorAll('main h2, main a.pilot-concept')]
      .filter(el => el.getClientRects().length).map(el => el.textContent.trim());
    return labels.join('|') === 'My note|Reviewed summary|Linked questions|Find related concepts' &&
      [...document.querySelectorAll('section[aria-labelledby="linked-questions"] h3')].some(el => el.textContent === text);
  }, wording);
}

async function scenarios(p) {
  const source = '/notes/note-nov06-doubles';
  const seeded = 'How much space should I leave between my partner and me in defence?';
  await p.go('/settings');
  await checkSampleAction(p, false);
  await p.go(source);
  await p.shows('Doubles defence. I kept drifting behind my partner');
  assert.equal(await p.evaluate(() => document.body.innerText.includes('Questions for my coach')), false);
  await p.click('RallyNote');

  const today = await p.wait(() => {
    const chicagoDate = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' });
    const selected = document.querySelector('a[aria-current="date"]');
    return selected && new URL(selected.href).searchParams.get('date') === chicagoDate &&
      selected.getAttribute('aria-label')?.startsWith(Number(chicagoDate.slice(-2)) + ',') && chicagoDate;
  });
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('nav[aria-label="Main navigation"] a')].map(a => a.innerText.trim())),
    ['Calendar', 'Lessons', 'Notes', 'My Questions']);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('main .action-stack a')].map(a => a.textContent)), ['Add a Lesson', 'Create a Note']);
  const beforeBrief = p.apiRequests.length;
  await p.go('/lessons/lesson-nov20-2026/brief');
  await p.shows('From past lesson notes');
  await p.wait(() => !!document.querySelector('section[aria-labelledby="past-lesson-notes"] a[href^="/notes/"]'));
  await p.shows(seeded);
  assert.deepEqual(p.apiRequests.slice(beforeBrief), [], 'opening the brief keeps past notes on device');
  await p.click('Generate AI practice focus');
  await p.shows('Move beside my partner after a lift.');
  assert.deepEqual(p.apiRequests.slice(beforeBrief), ['/api/lessons/brief']);
  console.log('PASS masthead, tab order, Chicago calendar and a bookmarked brief with source notes');

  const topic = '/topics/topic-doublesdefence';
  await p.go(topic);
  await p.wait(() => [...document.querySelectorAll('a')].some(a => a.pathname === '/notes/note-nov06-doubles'));
  await p.evaluate(() => [...document.querySelectorAll('a')].find(a => a.pathname === '/notes/note-nov06-doubles').click());
  await p.click('Back to Learning Topic');
  await p.wait(path => location.pathname === path, topic);
  console.log('PASS topic → source note → same topic');

  const newNotes = [];
  for (const [session, wording] of [['lesson-nov17a-2026', 'Morning return practice'], ['lesson-nov17b-2026', 'Evening defence practice']]) {
    await p.go('/lessons/' + session);
    await p.click('Create a Note');
    await checkLessonChoice(p, { choices: true, selected: session });
    if (session === 'lesson-nov17b-2026') {
      await p.click('Tie to a lesson');
      await checkLessonChoice(p);
      await p.click('Tie to a lesson');
      await p.click('10:00 AM · Coach Morgan · North Court 1');
      await checkLessonChoice(p, { choices: true, selected: 'lesson-nov17a-2026' });
      await p.click('Add missing lesson');
      await checkLessonChoice(p, { choices: true, fields: true });
      await p.click('6:00 PM · Coach Morgan · North Court 2');
      await checkLessonChoice(p, { choices: true, selected: session });
    }
    await p.field('#capture-text', wording);
    await p.click('Save');
    await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new' && Boolean(document.querySelector('.page-title')));
    await p.shows(wording);
    await p.click('Edit note');
    await p.field('#edit-note', wording + ' revised');
    await p.click('Save changes');
    await p.shows(wording + ' revised');
    newNotes.push(await p.evaluate(() => location.pathname));
  }
  assert.notEqual(newNotes[0], newNotes[1]);
  for (const [index, session] of ['lesson-nov17a-2026', 'lesson-nov17b-2026'].entries()) {
    await p.go('/lessons/' + session);
    await p.wait(own => [...document.querySelectorAll('a.note-row')].some(a => a.pathname === own), newNotes[index]);
    assert.equal(await p.evaluate(other => [...document.querySelectorAll('a.note-row')].some(a => a.pathname === other), newNotes[1 - index]), false);
  }
  console.log('PASS the two sessions on the same day save and edit distinct notes');

  const scheduled = new Date(today + 'T12:00:00Z');
  scheduled.setUTCDate(scheduled.getUTCDate() + 14);
  const scheduledDate = scheduled.toISOString().slice(0, 10);
  const recordsUrl = '/records?date=' + scheduledDate + '&status=scheduled';
  await p.go('/settings');
  for (const [label, plural, value] of [
    ['Coach', 'coaches', 'League coach'], ['Location', 'locations', 'Smoke court'], ['Time', 'times', '10:15'],
  ]) {
    await p.click('Add ' + label.toLowerCase());
    await p.field('input[aria-label="' + label + ' 1"]', value);
    await p.click('Save ' + plural);
    await p.shows('Favorite ' + plural + ' saved.');
  }
  await p.go(recordsUrl);
  await p.click('Add a Lesson');
  await p.wait(() => document.querySelector('main > h1:first-child')?.textContent === 'Add a Lesson');
  await p.click('Cancel');
  await p.wait(path => location.pathname + location.search === path, recordsUrl);
  await p.go('/calendar?date=' + scheduledDate);
  await p.shows('No notes or lessons for this date');
  await p.click('Add a Lesson');
  await p.wait(day => document.querySelector('#date')?.value === day, scheduledDate);
  await chooseFavoriteTime(p, '#time');
  await enterSuggestedName(p, '#coach', 'League coach', ' visiting');
  await enterSuggestedName(p, '#location', 'Smoke court');
  await p.click('Save lesson');
  await p.wait(path => location.pathname + location.search === path, '/calendar?date=' + scheduledDate);
  await p.wait(() => {
    const record = [...document.querySelectorAll('a.record-row')].find(link => link.innerText.includes('Smoke court'));
    if (!record) return false;
    record.click();
    return true;
  });
  await p.wait(() => location.pathname.startsWith('/lessons/') && location.pathname !== '/lessons/new');
  await p.click('Reschedule');
  await p.wait(() => document.querySelector('#coach')?.value === 'League coach visiting' &&
    document.querySelector('#location')?.value === 'Smoke court');
  await chooseFavoriteTime(p, '#time');
  await p.field('#time', '11:45');
  await enterSuggestedName(p, '#location', 'Smoke court', ' annex');
  await p.click('Save changes');
  await p.shows('11:45 AM');
  await p.shows('League coach visiting');
  await p.shows('Smoke court annex');
  console.log('PASS favorites use one editable coach and location field; suggested, edited and custom values persist through rescheduling');
  const wording = 'Which brand of socks should I buy?';
  await p.go(source);
  await p.click('Find related concepts');
  await p.click('Add a question');
  await checkQuestionForm(p, true);
  const contextualExample = await readQuestionExample(p);
  await p.evaluate(() => document.querySelector('main .back-link').focus());
  await p.press('Tab', 9);
  await checkQuestionFocus(p);
  await p.press('Tab', 9);
  assert.equal(await readQuestionExample(p), contextualExample);
  await p.click('Save question');
  await p.shows('Enter your question.');
  await checkQuestionFocus(p);
  await p.call('Input.insertText', { text: wording });
  await checkQuestionFocus(p, wording);
  await saveQuestionAt(p, '2024-01-01T05:30:00Z');
  await checkSavedQuestion(p, wording, 'note-nov06-doubles');
  await checkAskedDate(p, wording, '2023-12-31', 'Sun, Dec 31, 2023');
  const waitForSwitch = (status, click = false) => p.wait((text, expected, activate) => {
    const group = document.querySelector('section[aria-labelledby="group-' + expected + '"]');
    const row = [...(group?.querySelectorAll('article') || [])].find(article => article.querySelector('h3')?.textContent === text);
    const control = row?.querySelector('button[role="switch"]:not([aria-disabled="true"])');
    if (control?.getAttribute('aria-checked') !== String(expected === 'resolved')) return false;
    if (control.innerText.trim() !== (expected === 'open' ? 'Open' : 'Resolved')) return false;
    if (document.querySelector('.undo-banner button')) return false;
    if (activate) control.click();
    return true;
  }, wording, status, click);
  await waitForSwitch('open', true);
  await waitForSwitch('resolved', true);
  await waitForSwitch('open', true);
  await waitForSwitch('resolved');
  await p.go('/questions');
  await waitForSwitch('resolved');
  await p.click('Remove from list', wording);
  await p.shows('Removed from list.');
  await p.go('/questions');
  await p.click('Undo');
  await waitForSwitch('resolved');
  await checkAskedDate(p, wording, '2023-12-31', 'Sun, Dec 31, 2023');
  await p.wait(w => [...document.querySelectorAll('article')].filter(row => row.innerText.includes(w)).length === 1, wording);
  console.log('PASS contextual question saves directly to My Questions with its source and no assigned lesson despite upcoming sessions');

  await p.click('Add a question');
  await checkQuestionForm(p, false);
  const personalExample = await readQuestionExample(p);
  await pointAtQuestion(p, true);
  await checkQuestionFocus(p);
  await p.click('Save question');
  await p.shows('Enter your question.');
  await checkQuestionFocus(p);
  await p.call('Input.insertText', { text: 'A question that I will discard.' });
  await p.go(await p.href());
  await p.wait(() => document.querySelector('#coach-wording')?.value === 'A question that I will discard.');
  await pointAtQuestion(p);
  await checkQuestionFocus(p, 'A question that I will discard.');
  await p.field('#coach-wording', '');
  await checkQuestionFocus(p);
  await p.press('Tab', 9);
  assert.equal(await readQuestionExample(p), personalExample);
  await p.click('Cancel');
  await p.wait(() => location.pathname === '/questions' && document.querySelector('h1')?.innerText === 'My Questions');
  assert.equal(await p.evaluate(() => document.body.innerText.includes('A question that I will discard.')), false);
  await p.click('Add a question');
  await checkQuestionForm(p, false);
  assert.equal(await readQuestionExample(p), personalExample);
  await pointAtQuestion(p);
  await checkQuestionFocus(p);
  await p.call('Input.insertText', { text: personalExample });
  await saveQuestionAt(p, '2024-07-01T04:30:00Z');
  await checkSavedQuestion(p, personalExample);
  await checkAskedDate(p, personalExample, '2024-06-30', 'Sun, Jun 30, 2024');
  console.log('PASS standalone question hides its hint on tap and click, preserves typed drafts on refocus, and saves manually typed wording even if it matches the example');

  // This sample lesson already has an assigned question, so cancellation produces an archive.
  const lessonId = 'lesson-nov20-2026';
  const futureRecord = '/lessons/' + lessonId;
  await p.go(futureRecord + '/reschedule');
  const cancellationDate = await p.wait(() => document.querySelector('#date')?.value);
  await p.go(futureRecord);
  await p.click('Cancel lesson');
  await p.shows('Record Cancellation');
  await p.click('Save cancellation');
  await p.wait(id => location.pathname === '/lessons/' + id, lessonId);
  const cancellationRecord = await p.href();
  await p.click('View cancellation note');
  await p.shows('Cancelled Lesson Note');
  await p.click('Edit note');
  await p.wait(() => !!document.querySelector('#edit-note'));
  await deleteFromDetail(p, 'Note', 'Delete this note?', cancellationRecord);
  await p.go(futureRecord);
  await p.shows('Cancelled');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('a')].some(a => a.textContent.trim() === 'View cancellation note')), false);
  await p.go('/records/cancellations');
  await p.click('View lesson record');
  await p.wait(id => location.pathname === '/lessons/' + id, lessonId);
  await p.go('/calendar?date=' + cancellationDate);
  await p.shows('No notes or lessons for this date');
  console.log('PASS cancelled session stays in history and leaves its calendar date empty');

  // The other scheduled lesson has no note until this question is tied to it.
  await p.go('/questions');
  await p.click('Tie to a lesson', personalExample);
  const futureDayLabel = scheduled.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  await p.wait(label => {
    const day = [...document.querySelectorAll('form[aria-label="Tie to a lesson"] button[aria-label]')]
      .find(button => button.getAttribute('aria-label').startsWith(label));
    if (day) day.click();
    return !!day;
  }, futureDayLabel);
  await p.shows('This will create a note for the selected lesson.');
  await p.click('Save to note', personalExample);
  const questionNote = await p.wait(wording => {
    const row = [...document.querySelectorAll('article')].find(article => article.querySelector('h3')?.textContent === wording);
    return row?.querySelector('a[href^="/notes/"]')?.getAttribute('href');
  }, personalExample);
  await p.go(questionNote);
  await checkLinkedNoteLayout(p, personalExample);
  const linkedOnlyId = new URL(questionNote, 'http://localhost').pathname.split('/').at(-1);
  const beforeLinkedOnly = p.apiRequests.length;
  await p.go('/questions/new?sourceNoteId=' + encodeURIComponent(linkedOnlyId));
  await readQuestionExample(p);
  assert.equal(await p.evaluate(() => !!document.querySelector('#question-ai-disclosure')), false);
  assert.deepEqual(p.apiRequests.slice(beforeLinkedOnly), [], 'a linked-question-only note opens with a local example');
  await p.go(questionNote);
  await p.click('Find related concepts');
  await p.wait(() => /split step/i.test(document.querySelector('section.card h2')?.textContent || ''));
  await p.click('Back to Lesson Note');
  await checkLinkedNoteLayout(p, personalExample);
  await p.click('Edit note');
  await p.wait(() => document.querySelector('#edit-note')?.value === '' && document.querySelector('#edit-topic')?.value === '');
  const addedText = 'I recorded the timing drill after practice.';
  await p.field('#edit-note', addedText);
  await p.click('Save changes');
  await p.shows(addedText);
  await p.go('/questions');
  await p.click('Answer', personalExample);
  const savedAnswer = 'Land as the opponent strikes the shuttle.';
  await p.field('form[aria-label="Answer question"] textarea', savedAnswer);
  await p.click('Save', personalExample);
  await p.shows('Answer saved.');
  await checkAskedDate(p, personalExample, '2024-06-30', 'Sun, Jun 30, 2024');
  const groupTitles = status => p.evaluate(group => [...document.querySelectorAll(
    'section[aria-labelledby="group-' + group + '"] article h3')].map(heading => heading.textContent), status);
  assert.deepEqual(await groupTitles('open'), [seeded, personalExample], 'answering an older question keeps it below newer open questions');
  assert.deepEqual(await groupTitles('resolved'), ['How low should my short serve cross the net?', wording],
    'resolving and restoring an older question keeps it below newer resolved questions');
  await p.go(questionNote);
  await checkLinkedNoteLayout(p, personalExample);
  assert.equal(await p.evaluate(() => document.querySelector('.pilot-personal .pilot-note-text').textContent), addedText);
  await p.wait(text => document.querySelector('section[aria-labelledby="linked-questions"]').innerText.includes(text), savedAnswer);
  console.log('PASS a question tied to a lesson without notes uses the standard note layout, finds a related card, and keeps an edited note and later answer together');
  console.log('PASS open and resolved questions show the original Chicago dates and stay newest first after linking, answering and changing status');

  const pastDate = '2020-01-15';
  const completedRecords = '/records?date=' + pastDate + '&status=completed';
  await p.go(completedRecords);
  await p.click('Add a Lesson');
  await p.wait(day => document.querySelector('#date')?.value === day, pastDate);
  await p.field('#time', '09:30');
  await p.field('#coach', 'Past lesson coach');
  await p.field('#location', 'Past lesson court');
  await p.click('Save lesson');
  await p.wait(path => location.pathname + location.search === path, completedRecords);
  await p.shows('Past lesson court');
  await p.shows('Completed');
  console.log('PASS the same lesson form logs a completed lesson and preserves the list filter');

}

async function dateNotesAndAnswers(p) {
  const today = await p.evaluate(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' }));
  const past = new Date(today + 'T12:00:00Z');
  past.setUTCDate(past.getUTCDate() - 3);
  const date = past.toISOString().slice(0, 10);
  const monthUrl = '/calendar?month=' + date.slice(0, 7);
  const dayUrl = '/calendar?date=' + date;
  const clickDate = async () => {
    await p.wait(path => {
      const cell = [...document.querySelectorAll('a')].find(a => a.pathname + a.search === path);
      if (cell) cell.click();
      return !!cell;
    }, dayUrl);
    await p.wait(path => location.pathname + location.search === path &&
      !!document.querySelector('a[href^="/notes/new?date="]'), dayUrl);
  };
  await p.go(monthUrl);
  await clickDate();
  await p.shows('No notes or lessons for this date');
  await p.click('Create a Note');
  const observation = 'Backhand practice with a friend at the park.';
  await checkLessonChoice(p);
  await p.field('#capture-text', observation);
  await p.evaluate(() => { document.documentElement.dataset.beforeSmokeRefresh = 'yes'; });
  await p.call('Page.reload');
  await p.wait(text => !document.documentElement?.dataset.beforeSmokeRefresh &&
    document.querySelector('#capture-text')?.value === text, observation);
  await checkLessonChoice(p);
  await p.click('Save');
  await p.shows('Saved note');
  await p.click('Back to Calendar');
  await p.wait(path => location.pathname + location.search === path, dayUrl);
  await p.shows(observation);
  await p.shows('No lessons for this date');
  await p.click('Back to Calendar');
  await p.wait(iso => [...document.querySelectorAll('a[aria-label]')].some(link =>
    new URL(link.href).searchParams.get('date') === iso && link.getAttribute('aria-label').endsWith(', 1 note')), date);
  await clickDate();
  await p.click('Create a Note');
  const linkedText = 'We practiced recovering to the center after a lift.';
  await p.wait(iso => new URLSearchParams(location.search).get('date') === iso && !!document.querySelector('#capture-text'), date);
  await p.field('#capture-text', linkedText);
  await checkLessonChoice(p);
  await p.click('Tie to a lesson');
  await checkLessonChoice(p, { fields: true });
  await chooseFavoriteTime(p, '#inline-lesson-time');
  await p.field('#inline-lesson-time', '14:00');
  await enterSuggestedName(p, '#inline-lesson-coach', 'League coach');
  await enterSuggestedName(p, '#inline-lesson-location', 'Smoke court');
  await p.field('#inline-lesson-coach', 'Coach Lee');
  await p.field('#inline-lesson-location', 'West Gym');
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), linkedText);
  await p.click('Save');
  await p.shows('Saved note');
  await p.shows(linkedText);
  const linkedPath = await p.evaluate(() => location.pathname);
  const reviewedObservation = 'My recovery reached the center after the second shot.';
  await p.click('Edit note');
  await p.field('#edit-topic', reviewedObservation);
  await p.click('Save changes');
  await p.shows(reviewedObservation);
  await p.go(dayUrl);
  await p.shows('West Gym');
  await p.shows(linkedText);
  console.log('PASS notes on empty dates persist, and adding a missing lesson preserves the note');

  await p.click('Create a Note');
  await checkLessonChoice(p);
  await p.click('Tie to a lesson');
  await p.click('2:00 PM · Coach Lee · West Gym');
  const selectedLesson = await p.evaluate(() => document.querySelector('input[name="capture-lesson"]:checked')?.value);
  assert.ok(selectedLesson && selectedLesson !== 'on');
  await p.click('Tie to a lesson');
  await checkLessonChoice(p);
  const soloText = 'I measured my recovery between rallies during solo practice.';
  await p.field('#capture-text', soloText);
  await p.click('Save');
  await p.shows(soloText);
  await p.wait(() => document.querySelector('h1')?.innerText === 'Note');
  const soloPath = await p.evaluate(() => location.pathname);
  await p.go('/lessons/' + selectedLesson);
  await p.wait(path => [...document.querySelectorAll('a.note-row')].some(link => link.pathname === path), linkedPath);
  assert.equal(await p.evaluate(path => [...document.querySelectorAll('a.note-row')].some(link => link.pathname === path), soloPath), false);
  console.log('PASS clearing Tie to a lesson leaves the saved note independent of the previously selected lesson');

  const question = 'How low should my short serve cross the net?';
  const answer = 'Aim for the yellow ribbon during the serve drill.';
  const openQuestion = 'How much space should I leave between my partner and me in defence?';
  const openAnswer = 'Stay side by side with enough room for both rackets.';
  const dayLabel = past.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const choose = label => p.evaluate(text => {
    const button = [...document.querySelectorAll('button[aria-label]')].find(b => b.getAttribute('aria-label').startsWith(text));
    if (button) button.click();
    return !!button;
  }, label);
  const checkEditor = (wording, mode, draft = '') => p.wait((questionText, activeAction, expectedText) => {
    const row = [...document.querySelectorAll('article')].find(article => article.querySelector('h3')?.textContent === questionText);
    const field = row?.querySelector('form textarea');
    if (activeAction === 'Tie to a lesson') {
      const calendar = row?.querySelector('[role="group"][aria-label="Lesson date calendar"]');
      if (!calendar?.getClientRects().length || field || row.querySelector('form').innerText.includes('Record the answer')) return false;
    } else {
      if (field?.labels?.[0]?.textContent.trim() !== 'Record the answer' || !field.required || field.value !== expectedText) return false;
    }
    const buttons = [...row.querySelectorAll('button')];
    return ['Answer', 'Tie to a lesson'].every(label => {
      const button = buttons.find(b => b.innerText.trim() === label || (label === 'Answer' && b.innerText.trim() === 'Edit answer'));
      return button && !button.disabled && !getComputedStyle(button).textDecorationLine.includes('line-through') &&
        button.getAttribute('aria-expanded') === String(label === activeAction);
    });
  }, wording, mode, draft);
  async function selectLesson() {
    await p.wait(() => !!document.querySelector('[role="group"][aria-label="Lesson date calendar"]')?.getClientRects().length);
    if (!await choose(dayLabel)) {
      await choose('Previous month');
      await p.wait(text => [...document.querySelectorAll('button[aria-label]')].some(b => b.getAttribute('aria-label').startsWith(text)), dayLabel);
      assert.ok(await choose(dayLabel));
    }
    await p.shows('West Gym');
  }
  const checkSavedTie = (status, wording, answerText) => p.wait((group, text, savedAnswer, path) => {
    const rows = document.querySelectorAll('section[aria-labelledby="group-' + group + '"] article');
    const row = [...rows].find(article => article.querySelector('h3')?.textContent === text);
    if (!row) return false;
    const answerLabel = row.querySelector('p strong');
    const answerMatches = savedAnswer ? answerLabel?.textContent.trim() === 'Answer' && answerLabel.parentElement.innerText.includes(savedAnswer) : !answerLabel;
    return answerMatches &&
      row.querySelector('[role="switch"]')?.getAttribute('aria-checked') === String(group === 'resolved') &&
      [...row.querySelectorAll('a')].some(link => link.pathname === path);
  }, status, wording, answerText, linkedPath);
  await p.click('My Questions');
  for (const [status, wording, reply] of [['resolved', question, answer], ['open', openQuestion, openAnswer]]) {
    await p.wait((group, text) => {
      const rows = document.querySelectorAll('section[aria-labelledby="group-' + group + '"] article');
      const row = [...rows].find(article => article.querySelector('h3')?.textContent === text);
      const actions = [...(row?.querySelectorAll('button') || [])].filter(button => !button.disabled).map(button => button.innerText.trim());
      return actions.includes('Answer') && actions.includes('Tie to a lesson');
    }, status, wording);
    await p.click('Tie to a lesson', wording);
    await checkEditor(wording, 'Tie to a lesson');
    await selectLesson();
    await p.click('Save to note', wording);
    await p.shows('Question saved to the lesson note.');
    await p.go('/questions');
    await checkSavedTie(status, wording, '');
    await p.go(linkedPath);
    await p.shows(wording);
    assert.equal(await p.evaluate(text => document.body.innerText.includes(text), reply), false);
    await p.go('/questions');
    await p.click('Answer', wording);
    await checkEditor(wording, 'Answer', '');
    const partialReply = 'An unsubmitted first draft for this ' + status + ' question.';
    await p.field('form textarea', partialReply);
    await p.click('Tie to a lesson', wording);
    await checkEditor(wording, 'Tie to a lesson');
    await p.click('Answer', wording);
    await checkEditor(wording, 'Answer', partialReply);
    await p.click('Tie to a lesson', wording);
    await selectLesson();
    await p.click('Save to note', wording);
    await p.shows('Question saved to the lesson note.');
    await checkSavedTie(status, wording, '');
    await p.click('Answer', wording);
    await checkEditor(wording, 'Answer', partialReply);
    await p.field('form textarea', reply);
    await p.click('Save', wording);
    await p.shows('Answer saved.');
    await p.go('/questions');
    await checkSavedTie(status, wording, reply);
    const revisedDraft = 'An unsubmitted edit to the saved ' + status + ' answer.';
    await p.click('Edit answer', wording);
    await checkEditor(wording, 'Answer', reply);
    await p.field('form textarea', revisedDraft);
    await p.click('Tie to a lesson', wording);
    await checkEditor(wording, 'Tie to a lesson');
    await selectLesson();
    await p.click('Save to note', wording);
    await p.shows('Question and answer saved to the lesson note.');
    await checkSavedTie(status, wording, reply);
    await p.click('Edit answer', wording);
    await checkEditor(wording, 'Answer', revisedDraft);
    await p.go(linkedPath);
    await checkLinkedNoteLayout(p, wording);
    assert.equal(await p.evaluate(() => document.querySelector('.pilot-personal .pilot-note-text').textContent), linkedText);
    await p.wait(text => document.querySelector('.pilot-summary')?.innerText.includes(text), reviewedObservation);
    await p.wait(text => document.querySelector('section[aria-labelledby="linked-questions"]').innerText.includes(text), reply);
    assert.equal(await p.evaluate(text => document.body.innerText.includes(text), revisedDraft), false);
    await p.go('/questions');
    await checkSavedTie(status, wording, reply);
  }
  console.log('PASS the lesson calendar opens first and both unanswered questions appear on their note after reload');
  console.log('PASS tying an Open or Resolved question keeps unsaved drafts in Answer and uses only its saved answer in the note');
  await p.click('Notes');
  await p.field('input[type="search"]', 'yellow ribbon');
  await p.wait(path => {
    const matches = [...document.querySelectorAll('a.note-row')];
    return matches.length === 1 && matches[0].pathname === path;
  }, linkedPath);
  const waitForResultsFocus = () => p.wait(() => document.activeElement?.matches('section[aria-label="Search results"]'));
  await p.click('Search');
  await waitForResultsFocus();
  const visibleUrls = () => p.evaluate(() => [location.href, ...[...document.querySelectorAll('a')].map(a => a.href)]);
  assert.ok((await visibleUrls()).every(url => !/yellow|ribbon/i.test(url)), 'keep the search term out of the address and return links');
  await p.evaluate(() => document.querySelector('a.note-row').click());
  await p.shows(question);
  await p.shows(answer);
  await p.shows(openQuestion);
  await p.shows(openAnswer);
  assert.ok((await visibleUrls()).every(url => !/yellow|ribbon/i.test(url)));
  await p.click('Notes');
  await p.field('#notes-search', 'friend at the park');
  await p.wait(() => document.querySelectorAll('a.note-row').length === 1 && document.querySelector('a.note-row').innerText.includes('friend at the park'));
  await p.evaluate(() => history.back());
  await p.shows(openAnswer);
  await p.click('Back to Notes');
  await p.wait(path => document.querySelector('#notes-search')?.value === 'yellow ribbon' &&
    document.querySelectorAll('a.note-row').length === 1 && document.querySelector('a.note-row').pathname === path, linkedPath);
  await p.click('Calendar');
  await p.shows('Next lesson');
  await p.click('Notes');
  await p.wait(() => document.querySelector('#notes-search')?.value === '' && document.querySelectorAll('a.note-row').length > 1);
  await p.wait(() => {
    const input = document.querySelector('#notes-search');
    return input?.labels?.[0]?.textContent.trim() === 'Search by keyword' && input.placeholder === 'e.g. defense';
  });
  await p.field('#notes-search', 'defense');
  await p.evaluate(() => document.querySelector('#notes-search').focus());
  await p.press('Enter', 13);
  await waitForResultsFocus();
  await p.wait(() => {
    const rows = [...document.querySelectorAll('a.note-row')];
    return rows.some(a => a.pathname === '/notes/note-nov06-doubles' && a.innerText.includes('Doubles defence')) &&
      !rows.some(a => a.pathname === '/notes/note-oct30-shortserve');
  });
  assert.ok((await visibleUrls()).every(url => !/defen[cs]e/i.test(url)));
  console.log('PASS Search and Enter focus the results, and defense finds a saved note written with defence');
  console.log('PASS tied coach answers are searchable; each private search survives other Notes visits and a fresh visit starts empty');

  const scopeTerm = 'drifting behind my partner';
  for (const [name, value] of [['date', '2000-01-01'], ['lessonId', selectedLesson], ['date', 'cancelled']]) {
    const start = '/notes?' + new URLSearchParams([[name, value]]);
    await p.go(start);
    await p.field('#notes-search', scopeTerm);
    await p.wait((key, scope) => new URLSearchParams(location.search).get(key) === scope &&
      document.querySelector('section[aria-label="Search results"]')?.innerText.includes('No notes match these filters.'), name, value);
    const scopedView = await p.href();
    await p.click(name === 'lessonId' || value === 'cancelled' ? 'Search all notes' : 'Show notes from all dates');
    await p.wait(term => document.querySelector('#notes-search')?.value === term &&
      document.querySelectorAll('a.note-row').length === 1 && document.querySelector('a.note-row').pathname === '/notes/note-nov06-doubles', scopeTerm);
    await p.field('#notes-search', 'yellow ribbon');
    await p.wait(path => document.querySelectorAll('a.note-row').length === 1 && document.querySelector('a.note-row').pathname === path, linkedPath);
    await p.field('#notes-search', '');
    await p.wait(() => location.pathname + location.search === '/notes' && document.querySelectorAll('a.note-row').length > 1);
    await p.evaluate(() => history.back());
    await p.wait((route, term) => location.pathname + location.search === route && document.querySelector('#notes-search')?.value === term &&
      document.querySelector('section[aria-label="Search results"]')?.innerText.includes('No notes match these filters.'), scopedView, scopeTerm);
    await p.field('#notes-search', '');
    await p.wait(route => location.pathname + location.search === route && document.querySelector('#notes-search')?.value === '', start);
  }
  console.log('PASS date, lesson and cancelled searches stay scoped; explicit widening, edits, clearing and Back preserve independent views');
  return { lessonId: selectedLesson, linkedPath, linkedText, question, answer, openAnswer, date };
}

async function teachingCardsFromMixedLanguageNotes(p) {
  const hasLanguagePicker = () => p.evaluate(() => Boolean(document.querySelector('select:has(option[value="zh-Hant"])')));
  const readCard = () => p.wait(() => {
    const title = document.querySelector('section.card h2');
    const passage = document.querySelector('section.card > p')?.innerText;
    const reference = document.querySelector('section.card footer a')?.href;
    return title && passage && reference && { title: title.innerText, passage, reference };
  });
  const pageCard = label => p.wait(name => {
    const button = document.querySelector('button[aria-label="' + name + '"]');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  }, label);

  await p.go('/notes/note-nov06-doubles');
  await p.click('Find related concepts');
  const original = await readCard();
  assert.match(original.title, /doubles/i);
  assert.doesNotMatch(original.passage, /\p{Script=Han}/u);
  assert.equal(await hasLanguagePicker(), false);
  await p.click('Back to Lesson Note');
  await p.shows('Doubles defence. I kept drifting behind my partner');

  const note = '雙打 rotation。練習雙打輪轉，也練接殺練習。';
  await p.go('/lessons/lesson-nov17a-2026');
  await p.click('Create a Note');
  await p.field('#capture-text', note);
  await p.click('Save');
  await p.click('Find related concepts');
  const rotation = await readCard();
  assert.match(rotation.title, /doubles rotation/i);
  assert.doesNotMatch(rotation.passage, /\p{Script=Han}/u);
  await p.shows(note);
  assert.equal(await hasLanguagePicker(), false);
  await pageCard('Next card');
  await p.shows('Score the return of a smash');
  const next = await readCard();
  assert.notEqual(next.reference, rotation.reference);
  await pageCard('Previous card');
  await p.shows(rotation.title);
  assert.deepEqual(await readCard(), rotation);
  console.log('PASS English and mixed-language notes open English teaching cards, page through a new card and retain the cited source');

  await p.click('Add a question');
  const englishQuestion = 'How does our doubles formation change when the other pair lifts after our defensive clear?';
  await checkQuestionForm(p, true);
  assert.equal(await readQuestionExample(p), englishQuestion);
  assert.equal(await hasLanguagePicker(), false);
  const formPath = await p.href();
  const oldBookmark = await p.evaluate(() => location.href + '&view=source');
  const draftKey = await p.evaluate(() => {
    const prefix = 'rally-note:question-draft:';
    const params = new URLSearchParams(location.search);
    return Object.keys(sessionStorage).find(key => {
      if (!key.startsWith(prefix)) return false;
      const [sourceId, , cardId] = JSON.parse(key.slice(prefix.length));
      return sourceId === params.get('sourceNoteId') && cardId === params.get('cardId');
    });
  });
  assert.ok(draftKey);
  await p.evaluate((key, wording) => {
    const draft = JSON.parse(sessionStorage.getItem(key));
    draft.wording = wording;
    delete draft.wordingChosen;
    sessionStorage.setItem(key, JSON.stringify(draft));
  }, draftKey, englishQuestion);
  await p.go(formPath);
  assert.equal(await readQuestionExample(p), englishQuestion);
  const custom = '請問，雙打從並排防守轉成前後進攻的時機怎麼看？';
  await p.field('#coach-wording', custom);
  await p.call('Page.navigate', { url: oldBookmark });
  await p.wait((route, value) => location.pathname + location.search === route && document.querySelector('#coach-wording')?.value === value, formPath, custom);
  await p.evaluate((key, wording, answer, sourceUrl) => {
    const draft = JSON.parse(sessionStorage.getItem(key));
    draft.wording = wording;
    delete draft.wordingChosen;
    draft.checked = { wording, result: { outcome: 'supported', answer, citations: [{ title: 'Saved reference', sourceUrl }] } };
    sessionStorage.setItem(key, JSON.stringify(draft));
  }, draftKey, englishQuestion, rotation.passage, rotation.reference);
  await p.call('Page.navigate', { url: oldBookmark });
  await p.shows('Source answer');
  await p.shows(rotation.passage);
  assert.equal(await p.evaluate(() => document.querySelector('main a[target="_blank"]')?.href), rotation.reference);
  await p.click('Back to My Question');
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, englishQuestion);
  await pointAtQuestion(p);
  await checkQuestionFocus(p, englishQuestion);
  await p.click('Cancel');
  assert.deepEqual(await readCard(), rotation);
  await p.click('Add a question');
  assert.equal(await readQuestionExample(p), englishQuestion);
  await pointAtQuestion(p);
  await checkQuestionFocus(p);
  await p.call('Input.insertText', { text: englishQuestion });
  await checkQuestionFocus(p, englishQuestion);
  // This draft predates the cancellation of the lesson the old form selected for it.
  await p.evaluate(key => {
    const draft = JSON.parse(sessionStorage.getItem(key));
    draft.targetLessonId = 'lesson-nov20-2026';
    sessionStorage.setItem(key, JSON.stringify(draft));
  }, draftKey);
  await p.go(formPath);
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, englishQuestion);
  await p.click('Save question');
  await checkSavedQuestion(p, englishQuestion, new URLSearchParams(formPath.split('?')[1]).get('sourceNoteId'));
  const sourceId = 'note-nov06-doubles';
  const noteDraft = 'My restored question from a note.';
  await p.evaluate((id, wording) => {
    const key = 'rally-note:question-draft:' + JSON.stringify([id, '/notes/' + id]);
    sessionStorage.setItem(key, JSON.stringify({ id: crypto.randomUUID(), wording, targetLessonId: '' }));
  }, sourceId, noteDraft);
  const suggestionCalls = () => p.apiRequests.filter(route => route === '/api/questions/suggest').length;
  const beforeRestore = suggestionCalls();
  await p.go('/questions/new?sourceNoteId=' + sourceId);
  await p.wait(text => document.querySelector('#coach-wording')?.value === text, noteDraft);
  assert.equal(suggestionCalls(), beforeRestore);
  await pointAtQuestion(p);
  await checkQuestionFocus(p, noteDraft);
  await p.field('#coach-wording', '');
  await p.wait(() => document.querySelector('#coach-wording')?.placeholder.startsWith('e.g. '));
  await checkQuestionFocus(p);
  await p.press('Tab', 9);
  await readQuestionExample(p);
  assert.equal(suggestionCalls(), beforeRestore, 'opening and editing a contextual question uses local examples');
  await p.click('Generate AI example');
  await p.shows('The AI example is ready');
  assert.equal(suggestionCalls(), beforeRestore + 1);
  await p.click('Cancel');
  await p.shows('Doubles defence. I kept drifting behind my partner');
  assert.ok(!p.apiRequests.includes('/api/knowledge/check'));
  console.log('PASS card hints stay outside the question value, and manually typed matching wording survives reload and saves verbatim');
}

async function chatTutor(p) {
  const reflectRoute = '/api/notes/reflect';
  const draftRoute = '/api/notes/chat-draft';
  const chatButton = 'Chat with your AI tutor (optional)';
  const finishButton = 'Review draft';
  const composer = '#tutor-composer';
  const greeting = "Hi! What's one moment from this lesson you'd like to talk through?";
  const requestStart = p.apiRequests.length;

  async function openEditor(lesson = 'lesson-nov17a-2026') {
    await p.go('/lessons/' + lesson);
    await p.click('Create a Note');
    await p.wait(() => !!document.querySelector('#capture-text'));
  }
  async function openChat(label = chatButton) {
    await p.click(label);
    await p.shows(greeting);
  }
  async function replyAfter(action, completedRounds) {
    const from = p.apiResponses.length;
    await action();
    await until(() => p.apiResponses.slice(from).some(r => r.path === reflectRoute && r.status === 200),
      'successful new response to follow-up ' + completedRounds);
    await p.wait(count =>
      !document.querySelector('[aria-label="AI tutor is typing"]') &&
      document.querySelectorAll('[role="log"] .tutor-bubble').length === count + 1, completedRounds);
  }
  async function share(text) {
    await p.field(composer, text);
    await p.click('Send');
  }
  async function checkChatFinished() {
    await p.shows('Review AI draft');
    assert.equal(await p.evaluate(names => [...document.querySelectorAll('button')].some(b => names.includes(b.textContent.trim())), [chatButton, 'Resume chat']), false);
  }
  async function finishDraft() {
    const from = p.apiResponses.length;
    await p.click(finishButton);
    await p.wait(() => !!document.querySelector('#capture-text'));
    await checkChatFinished();
    assert.deepEqual(p.apiResponses.slice(from).filter(r => r.path === draftRoute),
      [{ path: draftRoute, status: 200 }]);
    return p.evaluate(() => document.querySelector('#capture-text').value);
  }
  const transcript = () => p.evaluate(() => [...document.querySelectorAll('[role="log"] .learner-bubble, [role="log"] .tutor-bubble')]
    .filter(el => el.querySelector('.chat-message-text'))
    .map(el => ({ role: el.querySelector('strong').textContent === 'You' ? 'learner' : 'tutor', text: el.querySelector('.chat-message-text').textContent })));
  const setMotion = value => p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });

  await p.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await openEditor();
  await p.shows(chatButton);
  await p.shows('Answer up to three follow-up questions');
  await p.field('#capture-text', 'Morning return practice direct save');
  await p.click('Save');
  await p.shows('Morning return practice direct save');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  assert.deepEqual(p.apiRequests.slice(requestStart), []);
  console.log('PASS direct type-and-save makes zero AI calls');

  await openEditor();
  await p.field('#capture-text', 'a'.repeat(2001));
  await openChat();
  await p.click('Use this as my opening share');
  await p.shows('Shorten this message by 1 character');
  assert.equal(await p.evaluate(() => document.querySelector('#tutor-composer').value.length), 2001);
  await p.evaluate(() => document.querySelector('#tutor-composer').focus());
  await p.press('Enter', 13);
  assert.deepEqual(p.apiRequests.slice(requestStart), [], 'oversize text stays editable without an AI request');
  await p.field(composer, 'a'.repeat(2000));
  await replyAfter(() => p.click('Send'), 1);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('[role="log"] strong')].map(el => el.textContent)),
    ['AI tutor', 'You', 'AI tutor']);
  await p.click('Cancel chat');
  const oldComposer = 'I also wanted to ask about timing.';
  await p.evaluate((greeting, text) => {
    const key = new URL(location.href).searchParams.get('draft');
    const saved = JSON.parse(sessionStorage.getItem(key));
    saved.chatHistory = [{ role: 'tutor', content: greeting }, { role: 'learner', content: 'b'.repeat(2001) }];
    saved.chatRoundCount = 0;
    saved.chatComposer = text;
    sessionStorage.setItem(key, JSON.stringify(saved));
    document.documentElement.dataset.hydratingOldTurn = 'yes';
  }, greeting, oldComposer);
  await p.call('Page.reload');
  await p.wait(() => document.documentElement && !document.documentElement.dataset.hydratingOldTurn && !!document.querySelector('#capture-text'));
  await openChat('Resume chat');
  await p.shows('Edit a saved message');
  assert.equal(await p.evaluate(() => document.querySelector('#tutor-repair').value), 'b'.repeat(2001));
  await p.field('#tutor-repair', 'I was late to the net.');
  await p.click('Save edited message');
  await replyAfter(() => p.click('Get tutor reply'), 1);
  assert.equal(await p.evaluate(() => document.querySelector('#tutor-composer').value), oldComposer);
  await p.click('Cancel chat');

  await openEditor();
  const observation = 'My backhand return landed short.';
  const feedback = 'My coach said to contact the shuttle earlier.';
  await p.field('#capture-text', observation + ' ' + feedback);
  await p.click('Generate AI summary');
  await p.shows('Review AI draft');
  assert.deepEqual(await p.evaluate(() => [
    document.querySelector('#capture-topics').value, document.querySelector('#capture-reminders').value,
    document.querySelector('input[type="checkbox"]').checked,
  ]), [observation, feedback, false]);
  const suggestion = await p.evaluate(() => document.querySelector('input[type="checkbox"]').parentElement.innerText.trim());
  await p.click('Save');
  await p.shows('Saved note');
  await p.shows(feedback);
  assert.equal(await p.evaluate(text => document.body.innerText.includes(text), suggestion), false);
  console.log('PASS draft review separates observations and coach feedback; unselected AI advice stays out of the saved note');
  const afterSummary = p.apiRequests.length;

  // Open from the existing editor by keyboard and exercise the normal-motion introduction.
  const original = 'We both went for the shot down the middle.';
  await openEditor();
  await p.field('#capture-text', original);
  await p.evaluate(() => document.querySelector('#capture-text').focus());
  await p.press('Tab', 9);
  assert.equal(await p.evaluate(() => document.activeElement?.innerText.trim()), chatButton);
  await p.press('Enter', 13);
  await p.wait(() => !!document.querySelector('.tutor-typing [aria-hidden="true"]'));
  await p.shows(greeting);
  assert.equal(await p.evaluate(() => window.innerWidth), 390);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await p.click('Use this as my opening share');
  assert.equal(await p.evaluate(() => document.querySelector('#tutor-composer').value), original);
  await p.click('Cancel chat');
  await p.wait(() => !!document.querySelector('#capture-text'));
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), original);
  assert.deepEqual(p.apiRequests.slice(afterSummary), []);
  console.log('PASS keyboard opens the tutor at 390px; opening and cancelling preserve the original note with zero AI calls');

  await setMotion('reduce');
  await openEditor('lesson-nov17b-2026');
  await p.field('#capture-text', original);
  await openChat();
  const expanded = original + ' I thought it was mine because it was on my forehand.';
  const earlyAnswer = 'Next time I would listen for my partner.';
  const release = p.holdNextRequest(reflectRoute);
  let earlyDraft;
  try {
    await share(expanded);
    await p.wait(() => !!document.querySelector('[aria-label="AI tutor is typing"]'));
    assert.equal(await p.evaluate(() => document.querySelectorAll('.tutor-typing').length), 0);
    await p.field(composer, earlyAnswer);
    assert.equal(await p.evaluate(name => [...document.querySelectorAll('button')].find(b => b.innerText === name)?.disabled, finishButton), false);
    earlyDraft = await finishDraft();
  } finally { release(); }
  assert.equal(earlyDraft.split(original).length - 1, 1, 'retain the overlapping original sentence once');
  assert.ok(earlyDraft.includes('on my forehand') && earlyDraft.includes(earlyAnswer), 'include expanded note and unsent words');
  await p.click('Original note');
  await p.field('#capture-text', earlyDraft + ' (edited)');
  const callsAfterFinish = p.apiRequests.length;
  await p.evaluate(() => { document.documentElement.dataset.beforeSmokeRefresh = 'yes'; });
  await p.call('Page.reload');
  await p.wait(() => document.documentElement && !document.documentElement.dataset.beforeSmokeRefresh && !!document.querySelector('#capture-text'));
  await checkChatFinished();
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), earlyDraft + ' (edited)');
  assert.equal(p.apiRequests.length, callsAfterFinish, 'a finished draft restores without another AI request');
  await p.click('Save');
  await p.shows(earlyDraft.split(/\s+/).at(-1) + ' (edited)');
  console.log('PASS early Finish includes unsent words and the expanded original once; reduced-motion pending status and editing work');

  await setMotion('no-preference');
  await openEditor();
  await p.click(chatButton);
  await p.wait(() => !!document.querySelector('.tutor-typing'));
  const fromRestore = p.apiRequests.length;
  const turns = ['I struggled with low serve placement.', 'I rushed my second serve.', 'I noticed my grip was tight.'];
  // Enter during the opening animation must preserve both the greeting and the learner's first turn.
  await replyAfter(async () => {
    await p.field(composer, turns[0]);
    const stillOpening = await p.evaluate(() => {
      document.querySelector('#tutor-composer').focus();
      return !!document.querySelector('.tutor-typing');
    });
    assert.ok(stillOpening, 'exercise the active greeting');
    await p.press('Enter', 13);
  }, 1);
  const beforeReload = await transcript();
  assert.equal(beforeReload[0].text, greeting);
  assert.equal(beforeReload[1].text, turns[0]);
  assert.match(beforeReload[2].text, /\?$/);
  await p.field(composer, turns[1]);
  // Wait for the old document to be replaced, even though the draft URL is unchanged.
  await p.evaluate(() => { document.documentElement.dataset.beforeSmokeRefresh = 'yes'; });
  await p.call('Page.reload');
  await p.wait(() => document.documentElement && !document.documentElement.dataset.beforeSmokeRefresh && !!document.querySelector('#capture-text'));
  await openChat('Resume chat');
  assert.deepEqual(await transcript(), beforeReload, 'restore exact learner and tutor text, with a single greeting');
  assert.equal(await p.evaluate(() => document.querySelector('#tutor-composer').value), turns[1]);
  assert.deepEqual(p.apiRequests.slice(fromRestore), [reflectRoute], 'restoring does not replay the request');
  console.log('PASS refresh restores sent learner text, the exact tutor reply and unsent input');

  await replyAfter(() => p.click('Send'), 2);
  await replyAfter(() => share(turns[2]), 3);
  const tutorTurns = (await transcript()).filter(m => m.role === 'tutor');
  const finalAnswer = 'I will ask my coach about the recovery step after serving.';
  await share(finalAnswer);
  await p.shows(finalAnswer);
  const fullDraft = await finishDraft();
  for (const text of [...turns, finalAnswer]) assert.ok(fullDraft.includes(text), 'include learner turn: ' + text);
  for (const tutor of tutorTurns) assert.ok(!fullDraft.includes(tutor.text), 'exclude tutor wording from the saved note');
  assert.deepEqual(p.apiRequests.slice(fromRestore), [reflectRoute, reflectRoute, reflectRoute, draftRoute],
    'resume with the existing round count; final answer makes no fourth request');
  await p.click('Save');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  await p.shows(finalAnswer);
  console.log('PASS three follow-ups across refresh; the final answer reaches the saved note with no fourth request');

  await openEditor('lesson-nov17b-2026');
  await openChat();
  const fromFailure = p.apiRequests.length;
  const recovered = 'I worked on net kills today.';
  const later = 'My racket was too low.';
  const unsent = 'I want to raise it earlier.';
  const reflectError = 'Reflect unavailable for this test.';
  const draftError = 'Draft unavailable for this test.';
  const manualButton = 'Use this chat as a note';
  const recoveryActions = ['Try again', manualButton];
  const tutorActions = () => p.evaluate(() => [...document.querySelectorAll('.tutor-chat button')]
    .filter(button => button.getClientRects().length).map(button => button.innerText.trim()));
  p.failNextRequest(reflectRoute, reflectError);
  await share(recovered);
  await p.shows(reflectError);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.tutor-chat [role="alert"]')).color), 'rgb(117, 117, 117)');
  assert.equal(await p.evaluate(() => document.querySelector('[aria-label="AI tutor is typing"]') !== null), false);
  assert.deepEqual(await tutorActions(), recoveryActions);
  const releaseRetry = p.holdNextRequest(reflectRoute);
  await replyAfter(async () => {
    try {
      await p.click('Try again');
      await p.wait(() => !!document.querySelector('[aria-label="AI tutor is typing"]'));
      assert.deepEqual(await tutorActions(), recoveryActions, 'keep recovery actions while the retry is pending');
    } finally { releaseRetry(); }
  }, 1);
  assert.deepEqual((await transcript()).filter(m => m.role === 'learner').map(m => m.text), [recovered]);
  assert.deepEqual(await tutorActions(), ['Send', finishButton, 'Cancel chat']);
  assert.ok((await finishDraft()).includes(recovered));
  assert.deepEqual(p.apiRequests.slice(fromFailure), [reflectRoute, reflectRoute, draftRoute]);
  console.log('PASS failed follow-up offers two recovery actions; a successful retry restores normal chat and Finish');

  await openEditor();
  await p.field('#capture-text', original);
  await openChat();
  const fromManual = p.apiRequests.length;
  await replyAfter(() => share(recovered), 1);
  const deliveredReply = (await transcript()).at(-1);
  assert.equal(deliveredReply.role, 'tutor');
  assert.notEqual(deliveredReply.text, greeting);
  const releaseFailure = p.holdNextRequest(reflectRoute);
  p.failNextRequest(reflectRoute, reflectError);
  try {
    await share(later);
    await p.wait(() => !!document.querySelector('[aria-label="AI tutor is typing"]'));
    await p.field(composer, unsent);
  } finally { releaseFailure(); }
  await p.shows(reflectError);
  assert.deepEqual(await tutorActions(), recoveryActions);
  await p.click(manualButton);
  await checkChatFinished();
  const manualNote = await p.evaluate(() => document.querySelector('#capture-text').value);
  for (const text of [original, recovered, later, unsent]) assert.ok(manualNote.includes(text));
  assert.ok(!manualNote.includes(deliveredReply.text));
  const contribution = await p.wait(() => {
    const box = document.querySelector('input[type="checkbox"]');
    return box && { label: box.parentElement.innerText.trim(), selected: box.checked };
  });
  assert.deepEqual(contribution, { label: deliveredReply.text, selected: false });
  await p.click(deliveredReply.text);
  await p.click('Save');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  const savedManualNote = await p.href();
  await p.go('/notes');
  await p.shows('Create a Note');
  await p.go(savedManualNote);
  await p.wait(() => !!document.querySelector('.pilot-personal .pilot-note-text'));
  assert.equal(await p.evaluate(() => document.querySelector('.pilot-personal .pilot-note-text').textContent), manualNote);
  await p.shows('AI suggestions');
  await p.shows(deliveredReply.text);
  assert.deepEqual(p.apiRequests.slice(fromManual), [reflectRoute, reflectRoute], 'manual recovery, save and reopen make no AI calls');
  console.log('PASS offline recovery keeps learner words and saves an explicitly chosen AI reply separately');

  await openEditor();
  await openChat();
  const fromDraftFailure = p.apiRequests.length;
  await replyAfter(() => share(recovered), 1);
  const draftTutorReply = (await transcript()).at(-1).text;
  p.failNextRequest(draftRoute, draftError);
  await p.click(finishButton);
  await p.shows(draftError);
  await p.click(manualButton);
  await checkChatFinished();
  const fallbackNote = await p.evaluate(() => document.querySelector('#capture-text').value);
  assert.equal(fallbackNote, recovered);
  await p.click('Save');
  await p.shows('Saved note');
  assert.equal(await p.evaluate(text => document.body.innerText.includes(text), draftTutorReply), false);
  assert.deepEqual(p.apiRequests.slice(fromDraftFailure), [reflectRoute, draftRoute]);
  assert.ok(!p.apiRequests.includes('/api/voice/transcribe'));
  console.log('PASS failed draft generation independently offers offline recovery');
}

async function manualSaveAtLimit(p) {
  const note = 'I practiced low serves to the center line.';
  const revision = note + ' My coach asked me to keep the backswing short.';
  await p.go('/lessons/lesson-nov17a-2026');
  await p.click('Create a Note');
  await p.field('#capture-text', note);
  assert.deepEqual(p.apiRequests, []);
  await p.click('Generate AI summary');
  await p.shows('RallyNote isn’t accepting new AI requests right now.');
  assert.deepEqual(p.apiResponses, [{ path: '/api/notes/summarize', status: 429 }]);
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), note);

  await p.field('#capture-text', revision);
  await p.click('Save');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  await p.shows(revision);
  const saved = await p.href();
  await p.go('/notes');
  await p.shows('Create a Note');
  await p.go(saved);
  await p.shows(revision);
  assert.deepEqual(p.apiRequests, ['/api/notes/summarize']);
  console.log('PASS 429 leaves the draft editable; manual save and a fresh load preserve the revised text with zero further API requests');
}

async function deleteFromDetail(p, kind, prompt, back) {
  const button = await p.wait(prefix => {
    const heading = document.querySelector('main h1');
    const control = [...document.querySelectorAll('main button.delete-item')].find(b => b.getAttribute('aria-label')?.startsWith(prefix));
    if (!heading || !control) return false;
    const title = heading.getBoundingClientRect();
    const bounds = control.getBoundingClientRect();
    const icon = control.querySelector('svg');
    const size = icon?.getBoundingClientRect();
    return { label: control.getAttribute('aria-label'), text: control.innerText.trim(),
      visibleIcon: icon?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && size.width > 0 && size.height > 0,
      besideTitle: bounds.left >= title.right - 1 && bounds.right <= innerWidth + 1 &&
        bounds.top <= title.bottom && bounds.bottom >= title.top,
      touchSize: Math.min(bounds.width, bounds.height) };
  }, kind === 'Lesson' ? 'Delete lesson on ' : 'Delete note from ');
  assert.equal(button.text, '', 'single-item delete uses an icon without visible button text');
  assert.ok(button.visibleIcon && button.besideTitle && button.touchSize >= 44, 'named trash icon beside the detail heading with a 44px touch target');
  const detail = await p.href();
  await p.confirmAction(button.label, prompt, 'Cancel');
  assert.equal(await p.href(), detail);
  await p.go(detail);
  await p.confirmAction(button.label, prompt, 'Delete');
  await p.wait(path => location.pathname + location.search === path, back);
  await p.go(detail);
  await p.shows(kind + ' not found.');
  await p.go(back);
}

async function deleteAndClear(p, fixture) {
  async function checkListHasNoTrash() {
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('main button, main a')].some(control =>
      control.matches('.delete-item') || /^Delete\b/i.test(control.getAttribute('aria-label') || control.innerText.trim()))), false);
  }
  async function openListedDetail(path) {
    await p.wait(target => [...document.querySelectorAll('a.record-row, a.note-row')].some(link => link.pathname === target), path);
    await checkListHasNoTrash();
    await p.evaluate(target => [...document.querySelectorAll('a.record-row, a.note-row')].find(link => link.pathname === target).click(), path);
  }

  async function cancellationHistory() {
    await p.go('/records/cancellations');
    return p.wait(() => {
      const entries = [...document.querySelectorAll('article')];
      return entries.length > 0 && entries.map(entry => entry.innerText);
    });
  }

  const history = await cancellationHistory();
  await p.go('/questions');
  await p.shows(fixture.answer);
  await checkListHasNoTrash();
  await p.wait(text => [...document.querySelectorAll('article')].some(row =>
    row.querySelector('h3')?.innerText === text && [...row.querySelectorAll('button')].some(button => button.innerText.trim() === 'Remove from list')), fixture.question);
  const dayUrl = '/calendar?date=' + fixture.date;
  await p.go(dayUrl);
  await p.shows('West Gym');
  await p.shows(fixture.linkedText);
  await checkListHasNoTrash();
  const filteredLessons = '/records?date=' + fixture.date + '&status=completed';
  await p.go(filteredLessons);
  await openListedDetail('/lessons/' + fixture.lessonId);
  await deleteFromDetail(p, 'Lesson', 'West Gym', filteredLessons);
  await p.shows('No lessons match these filters.');
  await p.go(dayUrl);
  await p.shows('No lessons for this date.');
  await p.wait(path => [...document.querySelectorAll('a.note-row')].some(link => link.pathname === path), fixture.linkedPath);
  await p.go(fixture.linkedPath);
  await p.shows(fixture.linkedText);
  await p.shows(fixture.answer);
  await p.shows(fixture.openAnswer);
  assert.equal(await p.evaluate(() => document.querySelector('h1').innerText), 'Note');
  assert.deepEqual(await cancellationHistory(), history, 'deleting a lesson leaves unrelated cancellation history intact');

  await p.go('/notes');
  await p.wait(path => [...document.querySelectorAll('a.note-row')].some(link => link.pathname === path), fixture.linkedPath);
  await checkListHasNoTrash();
  await p.go(dayUrl);
  await openListedDetail(fixture.linkedPath);
  await deleteFromDetail(p, 'Note', fixture.linkedText.slice(0, 20), dayUrl);
  await p.shows('No lessons for this date.');
  assert.equal(await p.evaluate(path => [...document.querySelectorAll('a.note-row')].some(link => link.pathname === path), fixture.linkedPath), false);
  await p.go('/questions');
  await p.shows(fixture.question);
  await p.shows(fixture.answer);
  await p.shows(fixture.openAnswer);
  console.log('PASS lists have no trash controls; detail deletion restores the date or lesson filter and preserves questions and answers');

  await p.click('Calendar');
  await p.shows('Next lesson');
  assert.equal(await p.evaluate(() => !!document.querySelector('button[aria-label="Clear all data"]')), false);
  await p.click('Settings');
  await p.wait(() => [...document.querySelectorAll('button[aria-label="Clear all data"]')].some(button =>
    button.innerText.trim() === 'Clear all data' && getComputedStyle(button).textDecorationLine.includes('underline')));
  await p.wait(() => document.querySelector('input[aria-label="Coach 1"]')?.value === 'League coach' &&
    document.querySelector('input[aria-label="Location 1"]')?.value === 'Smoke court' &&
    document.querySelector('input[aria-label="Time 1"]')?.value === '10:15');
  await p.confirmAction('Clear all data', 'all RallyNote', 'Cancel');
  await checkSampleAction(p, false);
  await p.go('/questions');
  await p.shows(fixture.openAnswer);
  assert.deepEqual(await cancellationHistory(), history);
  await p.click('Calendar');
  await p.click('Settings');
  await p.confirmAction('Clear all data', 'all RallyNote', 'Clear all data');
  await p.shows('All RallyNote data cleared.');
  await p.wait(() => location.pathname === '/calendar' && location.search === '');
  await p.go('/calendar');
  await p.shows('No upcoming lessons.');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('a[aria-label]')].some(link =>
    /, \d+ (?:completed|scheduled|note)/.test(link.getAttribute('aria-label')))), false);
  await p.go('/notes');
  await p.shows('No saved notes yet.');
  await p.go('/questions');
  await p.shows('No open questions.');
  await p.shows('No resolved questions.');
  await p.go('/records/cancellations');
  await p.shows('No cancellations recorded.');
  await p.go('/records');
  await p.shows('No lessons match these filters.');

  console.log('PASS Clear all data preserves the journal on dismissal and leaves it empty after confirmation and reload');

  await p.go('/settings');
  await checkSampleAction(p, true);
  await p.go('/settings');
  await checkSampleAction(p, true);
  await p.click('Use sample data');
  await p.shows('Sample data added.');
  await checkSampleAction(p, false);
  await p.go('/settings');
  await checkSampleAction(p, false);
  await p.wait(() => document.getElementById('add-times') &&
    !document.querySelector('input[aria-label="Coach 1"], input[aria-label="Location 1"], input[aria-label="Time 1"]'));
  await p.go('/records');
  await p.shows('Coach Morgan');
  const restoredLessons = await p.evaluate(() => [...document.querySelectorAll('a.record-row')].map(a => a.pathname));
  assert.deepEqual(restoredLessons.sort(), ['oct30', 'nov06', 'nov13', 'nov17a', 'nov17b', 'nov20']
    .map(key => '/lessons/lesson-' + key + '-2026').sort());
  await openListedDetail('/lessons/lesson-oct30-2026');
  await p.wait(() => {
    const note = document.querySelector('a.note-row[href^="/notes/note-oct30-shortserve?"]');
    if (note) note.click();
    return !!note;
  });
  await p.wait(() => location.pathname === '/notes/note-oct30-shortserve');
  await p.shows('Practiced short serve, keeping the shuttle low over the net.');
  await p.go('/notes');
  await p.shows('Doubles defence. I kept drifting');
  assert.equal(await p.evaluate(() => document.querySelectorAll('main a.note-row').length), 3);
  await p.go('/questions');
  await p.shows('Open (1)');
  await p.shows('Resolved (1)');
  await p.shows('How low should my short serve cross the net?');
  assert.equal(await p.evaluate(answer => document.querySelector('main').innerText.includes(answer), fixture.openAnswer), false);
  await p.go('/questions?sourceNoteId=note-nov06-doubles');
  await p.shows('How much space should I leave between my partner and me in defence?');
  assert.equal(await p.evaluate(() => document.querySelectorAll('main article').length), 1);
  await p.go('/settings');
  await p.confirmAction('Clear all data', 'all RallyNote', 'Clear all data');
  await p.shows('All RallyNote data cleared.');
  await p.click('Settings');
  await checkSampleAction(p, true);
  await p.go('/records');
  await p.shows('No lessons match these filters.');
  await p.click('Add a Lesson');
  await p.field('#date', '2020-01-15');
  await p.field('#time', '11:00');
  await p.field('#coach', 'New journal coach');
  await p.field('#location', 'After reset court');
  await p.click('Save lesson');
  await p.shows('After reset court');
  await p.go('/settings');
  await checkSampleAction(p, true);
  await p.click('Use sample data');
  await p.shows('Sample data added.');
  await checkSampleAction(p, false);
  await p.go('/records');
  await p.shows('After reset court');
  assert.equal(await p.evaluate(() => document.querySelectorAll('a.record-row').length), 7);
  await p.go('/notes');
  await p.shows('Doubles defence. I kept drifting');
  assert.equal(await p.evaluate(() => document.querySelectorAll('main a.note-row').length), 3);
  await p.go('/questions');
  await p.shows('Open (1)');
  await p.shows('Resolved (1)');
  console.log('PASS Settings offers samples only after a confirmed clear; restoring preserves sample links and post-clear personal records, and hides the action across reloads');
}

async function main() {
  const base = new URL(process.argv[2] || 'http://127.0.0.1:3000');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.protocol !== 'http:') throw Error('Use a local HTTP test server.');
  const executable = await chromePath();
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'rallynote-smoke-'));
  let browser, page;
  try {
    // Give the headless desktop a mouse even on CI hosts without input hardware.
    browser = spawn(executable, ['--headless=new', '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2',
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
      '--disable-extensions', '--disable-background-networking', '--disable-sync',
      '--no-first-run', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + profile, 'about:blank'],
      { windowsHide: true, stdio: 'ignore' });
    const port = await until(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0], 'Chrome debugging port');
    async function openPage() {
      const tab = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
      return pageDriver(tab.webSocketDebuggerUrl, base.origin);
    }
    page = await openPage();
    async function checkTwoTabs() {
      const second = await openPage();
      try {
        await runJournalIntegrityCases(page, second);
        assert.deepEqual(second.errors, []);
        assert.deepEqual(second.blocked, []);
      } finally { second.close(); }
    }
    try {
      if (process.argv.includes('--search')) await runJournalSearchCases(page);
      else if (process.argv.includes('--layout')) await runJournalLayoutCases(page);
      else if (process.argv.includes('--navigation')) await runNavigationCases(page);
      else if (process.argv.includes('--integrity')) await checkTwoTabs();
      else if (process.argv.includes('--quota')) await manualSaveAtLimit(page);
      else {
        await scenarios(page);
        const linkedFixture = await dateNotesAndAnswers(page);
        await teachingCardsFromMixedLanguageNotes(page);
        await chatTutor(page);
        await deleteAndClear(page, linkedFixture);
        await runJournalSearchCases(page);
        await checkTwoTabs();
      }
    }
    catch (error) {
      const view = await page.evaluate(() => ({ path: location.pathname, visible: document.body.innerText.slice(0, 1100) })).catch(() => null);
      if (view) console.error('Current test page:', view, 'Browser errors:', page.errors, 'Blocked requests:', page.blocked);
      throw error;
    }
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.blocked, []);
  } finally {
    page?.close();
    if (browser && browser.exitCode === null) {
      const closed = once(browser, 'exit');
      browser.kill();
      await Promise.race([closed, delay(2000)]);
    }
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
