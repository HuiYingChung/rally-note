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
    } else if (message.method === 'Page.javascriptDialogOpening' && message.params.type === 'beforeunload') {
      void call('Page.handleJavaScriptDialog', { accept: true }).catch(error => errors.push(error.message));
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
  return { go, shows, click, field, evaluate, wait, href, call, press, close: () => socket.close(),
    errors, blocked, apiRequests, apiResponses, holdNextRequest,
    failNextRequest: (route, message) => failures.set(route, message) };
}

async function scenarios(p) {
  const source = '/notes/note-nov06-doubles';
  const seeded = 'How much space should I leave between my partner and me in defence?';
  await p.go(source);
  await p.shows('Doubles defence. I kept drifting behind my partner');
  assert.equal(await p.evaluate(() => document.body.innerText.includes('Questions for my coach')), false);
  await p.click('RallyNote');

  const today = await p.wait(() => {
    const chicagoDate = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' });
    const selected = document.querySelector('a[aria-current="date"]')?.getAttribute('aria-label');
    return selected?.split(',')[0] === chicagoDate && chicagoDate;
  });
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('nav[aria-label="Main navigation"] a')].map(a => a.innerText.trim())),
    ['Calendar', 'Lessons', 'Notes', 'My Questions']);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('main .action-stack a')].map(a => a.textContent)), ['Add a Lesson', 'Create a Note']);
  await p.go('/lessons/lesson-nov20-2026/brief');
  await p.shows('From past lesson notes');
  await p.wait(() => !!document.querySelector('section[aria-labelledby="past-lesson-notes"] a[href^="/notes/"]'));
  await p.shows(seeded);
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
    await p.field('#capture-text', wording);
    await p.click('Save');
    await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new' && Boolean(document.querySelector('.page-title')));
    await p.shows(wording);
    await p.click('Note actions');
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
  await p.go(recordsUrl);
  await p.click('Add a Lesson');
  await p.shows('Back to Lessons');
  await p.click('Cancel');
  await p.wait(path => location.pathname + location.search === path, recordsUrl);
  await p.go('/calendar?date=' + scheduledDate);
  await p.shows('No notes or lessons for this date');
  await p.click('Add a Lesson');
  await p.wait(day => document.querySelector('#date')?.value === day, scheduledDate);
  await p.field('#time', '10:15');
  await p.field('#coach', 'Smoke coach');
  await p.field('#location', 'Smoke court');
  await p.click('Save lesson');
  await p.wait(path => location.pathname + location.search === path, '/calendar?date=' + scheduledDate);
  await p.wait(() => {
    const record = [...document.querySelectorAll('a.record-row')].find(link => link.innerText.includes('Smoke court'));
    if (!record) return false;
    record.click();
    return true;
  });
  await p.wait(() => location.pathname.startsWith('/lessons/') && location.pathname !== '/lessons/new');
  const futureRecord = await p.href();
  const lessonId = new URL(futureRecord, 'http://localhost').pathname.split('/').pop();
  const wording = 'Which brand of socks should I buy?';
  await p.go(source);
  await p.click('Find related concepts');
  await p.click('Prepare a coach question');
  await p.field('#coach-wording', wording);
  await p.field('#target-lesson', lessonId);
  await p.click('Check for a source');
  await p.shows('No matching answer');
  await p.click('Back to Coach Question');
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, wording);
  await p.click('Save question');
  await p.shows(wording);
  await p.go('/questions');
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
  await p.wait(w => [...document.querySelectorAll('article')].filter(row => row.innerText.includes(w)).length === 1, wording);
  console.log('PASS contextual question, source lookup, save, resolve, remove and Undo');

  await p.go(futureRecord);
  await p.click('Cancel');
  await p.click('Save cancellation');
  await p.click('View cancellation note');
  await p.shows('Cancelled Lesson Note');
  await p.click('Note actions');
  await p.click('Edit note');
  await p.click('Delete note');
  await p.click('Keep note');
  await p.click('Delete note');
  await p.shows('Delete this note?');
  await p.click('Delete note');
  await p.wait(() => location.pathname === '/notes');
  await p.go(futureRecord);
  await p.shows('Cancelled');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('a')].some(a => a.textContent.trim() === 'View cancellation note')), false);
  await p.go('/records/cancellations');
  await p.click('View lesson record');
  await p.wait(id => location.pathname === '/lessons/' + id, lessonId);
  await p.go('/calendar?date=' + scheduledDate);
  await p.shows('No notes or lessons for this date');
  console.log('PASS cancelled session stays in history and leaves its calendar date empty');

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
  await p.field('#capture-text', observation);
  await p.click('Save');
  await p.shows('Saved note');
  await p.click('Back to Calendar');
  await p.wait(path => location.pathname + location.search === path, dayUrl);
  await p.shows(observation);
  await p.shows('No lessons for this date');
  await p.click('Back to Calendar');
  await p.wait(iso => !!document.querySelector('a[aria-label="' + iso + ', 1 note"]'), date);
  await clickDate();
  await p.click('Create a Note');
  const linkedText = 'We practiced recovering to the center after a lift.';
  await p.wait(iso => new URLSearchParams(location.search).get('date') === iso && !!document.querySelector('#capture-text'), date);
  await p.field('#capture-text', linkedText);
  await p.click('Add missing lesson');
  await p.field('#inline-lesson-time', '14:00');
  await p.field('#inline-lesson-coach', 'Coach Lee');
  await p.field('#inline-lesson-location', 'West Gym');
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), linkedText);
  await p.click('Save');
  await p.shows('Saved note');
  await p.shows(linkedText);
  const linkedPath = await p.evaluate(() => location.pathname);
  await p.go(dayUrl);
  await p.shows('West Gym');
  await p.shows(linkedText);
  console.log('PASS notes on empty dates persist, and adding a missing lesson preserves the note');

  const question = 'How low should my short serve cross the net?';
  const answer = 'Aim for the yellow ribbon during the serve drill.';
  await p.click('My Questions');
  await p.click('Answer', question);
  await p.field('form textarea', answer);
  await p.click('Save answer');
  await p.shows('Answer saved.');
  await p.go('/questions');
  await p.shows(answer);
  await p.click('Tie to a lesson', question);
  await p.wait(() => {
    const picker = document.querySelector('button[aria-label^="Lesson date,"]');
    if (picker) picker.click();
    return !!picker;
  });
  const dayLabel = past.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const choose = label => p.evaluate(text => {
    const button = [...document.querySelectorAll('button[aria-label]')].find(b => b.getAttribute('aria-label').startsWith(text));
    if (button) button.click();
    return !!button;
  }, label);
  if (!await choose(dayLabel)) {
    await choose('Previous month');
    await p.wait(text => [...document.querySelectorAll('button[aria-label]')].some(b => b.getAttribute('aria-label').startsWith(text)), dayLabel);
    assert.ok(await choose(dayLabel));
  }
  await p.shows('West Gym');
  await p.click('Save to note');
  await p.shows('Question and answer saved to the lesson note.');
  await p.click('Notes');
  await p.field('input[type="search"]', 'yellow ribbon');
  await p.wait(path => {
    const matches = [...document.querySelectorAll('a.note-row')];
    return matches.length === 1 && matches[0].pathname === path;
  }, linkedPath);
  const visibleUrls = () => p.evaluate(() => [location.href, ...[...document.querySelectorAll('a')].map(a => a.href)]);
  assert.ok((await visibleUrls()).every(url => !/yellow|ribbon/i.test(url)), 'keep the search term out of the address and return links');
  await p.evaluate(() => document.querySelector('a.note-row').click());
  await p.shows(question);
  await p.shows(answer);
  assert.ok((await visibleUrls()).every(url => !/yellow|ribbon/i.test(url)));
  await p.click('Back to Notes');
  await p.wait(path => document.querySelector('#notes-search')?.value === 'yellow ribbon' &&
    document.querySelectorAll('a.note-row').length === 1 && document.querySelector('a.note-row').pathname === path, linkedPath);
  await p.click('Calendar');
  await p.shows('Next lesson');
  await p.click('Notes');
  await p.wait(() => document.querySelector('#notes-search')?.value === '' && document.querySelectorAll('a.note-row').length > 1);
  console.log('PASS tied coach answers are searchable; Back restores the private search and a fresh Notes visit clears it');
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

  await p.click('Prepare a coach question');
  const englishQuestion = 'How does our doubles formation change when the other pair lifts after our defensive clear?';
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, englishQuestion);
  assert.equal(await hasLanguagePicker(), false);
  const custom = '請問，雙打從並排防守轉成前後進攻的時機怎麼看？';
  await p.field('#coach-wording', custom);
  await p.click('Check for a source');
  await p.shows('Source answer');
  await p.shows(custom);
  await p.shows(rotation.passage);
  const answer = () => p.evaluate(() => Array.from(document.querySelectorAll('h2')).find(el => el.textContent === 'Source answer')?.nextElementSibling?.innerText);
  assert.equal(await answer(), rotation.passage);
  const citation = () => p.evaluate(() => document.querySelector('main a[target="_blank"]')?.href);
  assert.equal(await citation(), rotation.reference);
  assert.equal(await hasLanguagePicker(), false);
  await p.click('Back to Coach Question');
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, custom);
  await p.field('#coach-wording', englishQuestion);
  await p.click('Check for a source');
  await p.shows('Source answer');
  await p.shows(englishQuestion);
  await p.shows(rotation.passage);
  assert.equal(await citation(), rotation.reference);
  assert.equal(await hasLanguagePicker(), false);
  await p.click('Back to Coach Question');
  await p.wait(value => document.querySelector('#coach-wording')?.value === value, englishQuestion);
  console.log('PASS edited Chinese and English questions retain their wording and receive the same cited English answer');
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
    .map(el => ({ role: el.classList.contains('learner-bubble') ? 'learner' : 'tutor', text: el.textContent })));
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

async function main() {
  const base = new URL(process.argv[2] || 'http://127.0.0.1:3000');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.protocol !== 'http:') throw Error('Use a local HTTP test server.');
  const executable = await chromePath();
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'rallynote-smoke-'));
  let browser, page;
  try {
    browser = spawn(executable, ['--headless=new', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
      '--disable-extensions', '--disable-background-networking', '--disable-sync',
      '--no-first-run', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + profile, 'about:blank'],
      { windowsHide: true, stdio: 'ignore' });
    const port = await until(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0], 'Chrome debugging port');
    const tab = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
    page = await pageDriver(tab.webSocketDebuggerUrl, base.origin);
    try {
      if (process.argv.includes('--quota')) await manualSaveAtLimit(page);
      else {
        await scenarios(page);
        await dateNotesAndAnswers(page);
        await teachingCardsFromMixedLanguageNotes(page);
        await chatTutor(page);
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
