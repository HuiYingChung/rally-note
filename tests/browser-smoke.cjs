// Run against a locally started production build with Node 22+ and a Chromium
// browser. Example: node tests/browser-smoke.cjs http://127.0.0.1:3210
// Pass --quota after the URL to verify manual saving against a local live server with exhausted quota.
// Pass --voice-cutoff to also record for a full minute with the synthetic microphone.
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
  let failTranscription = false;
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
      if (failTranscription && request.method === 'POST' && new URL(request.url).origin === origin &&
          new URL(request.url).pathname === '/api/voice/transcribe') {
        failTranscription = false;
        const body = JSON.stringify({ error: { code: 'SERVER_ERROR', message: 'Transcription unavailable for this test.', retryable: true } });
        void call('Fetch.fulfillRequest', { requestId, responseCode: 503,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(body).toString('base64'),
        }).catch(logUnexpected);
      } else if (new URL(request.url).origin === origin) void call('Fetch.continueRequest', { requestId }).catch(logUnexpected);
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
  const wait = (fn, ...args) => until(() => evaluate(fn, ...args), JSON.stringify(args) || fn.name);
  async function go(route) {
    await call('Page.navigate', { url: origin + route });
    await wait(expected => location.pathname + location.search === expected, route);
  }
  const shows = text => wait(value => document.body?.innerText.toLowerCase().includes(value.toLowerCase()), text);
  async function click(text, scope) {
    await wait((name, rowText) => {
      const root = rowText ? [...document.querySelectorAll('article, .card')].find(row => row.innerText.includes(rowText)) : document;
      const control = [...(root?.querySelectorAll('a, button') || [])].find(el => el.innerText.trim() === name && el.getClientRects().length && !el.disabled);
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
  return { go, shows, click, field, evaluate, wait, href, close: () => socket.close(), errors, blocked, apiRequests, apiResponses,
    failNextTranscription: () => { failTranscription = true; } };
}

async function scenarios(p) {
  const source = '/notes/note-nov06-doubles';
  const seeded = 'How much space should I leave between my partner and me in defence?';
  await p.go(source);
  await p.shows(seeded);
  await p.shows('Doubles defence. I kept drifting behind my partner');
  console.log('PASS fresh deep link seeds the source note and its linked question');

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
    await p.click('Add lesson note');
    await p.field('#capture-text', wording);
    await p.click('Save without AI summary');
    await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new' && Boolean(document.querySelector('.page-title')));
    await p.shows(wording);
    await p.click('Edit');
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
  console.log('PASS both Nov 17 sessions save and edit distinct notes');

  await p.go('/lessons/new');
  await p.field('#date', '2099-06-18');
  await p.field('#time', '10:15');
  await p.field('#coach', 'Smoke coach');
  await p.field('#location', 'Smoke court');
  await p.click('Save plan');
  await p.wait(() => location.pathname === '/calendar');
  await p.go('/records?date=2099-06-18');
  await p.wait(() => {
    const record = [...document.querySelectorAll('li a')].find(link => link.innerText.includes('Smoke court'));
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
  await p.go(source);
  await p.shows(wording);
  await p.go('/questions');
  await waitForSwitch('resolved');
  await p.click('Remove from list', wording);
  await p.shows('Kept as resolved in lesson notes.');
  await p.go(source);
  await p.shows(wording);
  await p.wait(w => [...document.querySelectorAll('.status-resolved')].some(s => s.parentElement.innerText.includes(w)), wording);
  await p.go('/questions');
  await p.click('Undo');
  await waitForSwitch('resolved');
  await p.wait(w => [...document.querySelectorAll('article')].filter(row => row.innerText.includes(w)).length === 1, wording);
  console.log('PASS contextual question → no match → save, remove, retain on source and Undo');

  await p.go(futureRecord);
  await p.click('Record cancellation');
  await p.click('Save cancellation');
  await p.click('View cancellation note');
  await p.shows('Cancelled Lesson Note');
  await p.shows(wording);
  await p.click('Edit');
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
  await p.go(source);
  await p.shows(wording);
  console.log('PASS cancellation archives resolved wording; deleting the archive preserves the event and original note');
}

async function voiceActivation(p) {
  await p.go('/lessons/lesson-nov17a-2026');
  await p.click('Add lesson note');
  await p.shows('Voice recordings are limited to 60 seconds');
  const requestStart = p.apiRequests.length;
  await p.evaluate(() => {
    const NativeAudioContext = window.AudioContext;
    window.restoreTestAudioContext = () => { window.AudioContext = NativeAudioContext; delete window.restoreTestAudioContext; };
    let attempts = 0;
    window.AudioContext = class extends NativeAudioContext {
      attempt = ++attempts;
      resumeCalls = 0;
      activated = false;
      get state() { return !this.activated && super.state === 'running' ? 'suspended' : super.state; }
      resume() {
        this.resumeCalls++;
        if (this.attempt === 1) return Promise.reject(new DOMException('Audio activation denied', 'NotAllowedError'));
        // On retry the automatic resume never settles, even after the manual resume succeeds.
        if (this.resumeCalls === 1) return new Promise(() => {});
        return super.resume().then(() => { this.activated = true; });
      }
    };
  });
  try {
    await p.click('Record voice');
    await p.click('Start recording');
    await p.wait(() => document.querySelector('[role="alert"]')?.textContent.includes('could not start audio'));
    await p.click('Record again');
    await p.click('Start recording');
    await p.wait(() => /^Recording duration: [1-9]\d* seconds$/.test(document.querySelector('[role="timer"]')?.ariaLabel));
    assert.deepEqual(p.apiRequests.slice(requestStart), []);
    await p.click('Cancel');
    await p.shows('Create Lesson Note');
    assert.deepEqual(p.apiRequests.slice(requestStart), []);
    console.log('PASS blocked audio activation reports an error; manual retry records with no API request before Stop');
  } finally {
    await p.evaluate(() => window.restoreTestAudioContext());
  }
}

async function voiceRecording(p, autoCutoff = false) {
  const route = '/api/voice/transcribe';
  const requestStart = p.apiRequests.length;
  const responseStart = p.apiResponses.length;
  const edited = 'We worked on recovering beside my partner after lifting the shuttle.';
  await p.go('/lessons/lesson-nov17a-2026');
  await p.click('Add lesson note');
  await p.shows('Voice recordings are limited to 60 seconds');
  await p.click('Record voice');
  await p.shows('Recording stops automatically at 60 seconds');
  await p.wait(() => /^Recording duration: [1-9]\d* seconds$/.test(document.querySelector('[aria-label^="Recording duration:"]')?.ariaLabel));
  await p.click('Stop and transcribe');
  await p.shows('Development transcription fixture');
  const original = await p.evaluate(() => document.querySelector('#capture-transcript').value);
  assert.match(original, /doubles defence/);
  await p.field('#capture-transcript', edited);
  assert.deepEqual(p.apiRequests.slice(requestStart), [route]);

  p.failNextTranscription();
  await p.click('Re-record');
  await p.wait(() => /^Recording duration: [1-9]\d* seconds$/.test(document.querySelector('[aria-label^="Recording duration:"]')?.ariaLabel));
  await p.click('Stop and transcribe');
  await p.shows('Transcription unavailable for this test');
  await p.click('Cancel');
  await p.wait(value => document.querySelector('#capture-transcript')?.value === value, edited);
  await p.click('Save without AI summary');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  await p.shows(edited);
  assert.deepEqual(p.apiRequests.slice(requestStart), [route, route]);
  assert.deepEqual(p.apiResponses.slice(responseStart), [{ path: route, status: 200 }, { path: route, status: 503 }]);
  console.log('PASS early stop transcribes once; cancel after failed re-record preserves and saves the edited transcript');

  if (!autoCutoff) return;
  await p.go('/lessons/lesson-nov17b-2026');
  await p.click('Add lesson note');
  await p.click('Record voice');
  await p.shows('Recording stops automatically at 60 seconds');
  await until(() => p.evaluate(() => /^Recording duration: (58|59) seconds$/.test(
    document.querySelector('[aria-label^="Recording duration:"]')?.ariaLabel)), 'last seconds of automatic recording', 75000);
  await p.shows('Development transcription fixture');
  assert.match(await p.evaluate(() => document.querySelector('#capture-transcript').value), /doubles defence/);
  assert.deepEqual(p.apiRequests.slice(requestStart), [route, route, route]);
  assert.deepEqual(p.apiResponses.slice(responseStart), [{ path: route, status: 200 }, { path: route, status: 503 }, { path: route, status: 200 }]);
  console.log('PASS full UI recording reaches the one-minute cutoff and submits once without pressing Stop');
}

async function manualSaveAtLimit(p) {
  const note = 'I practiced low serves to the center line.';
  const revision = note + ' My coach asked me to keep the backswing short.';
  await p.go('/lessons/lesson-nov17a-2026');
  await p.click('Add lesson note');
  await p.field('#capture-text', note);
  assert.deepEqual(p.apiRequests, []);
  await p.click('Generate AI summary');
  await p.shows('The request limit has been reached');
  assert.deepEqual(p.apiResponses, [{ path: '/api/notes/summarize', status: 429 }]);
  assert.equal(await p.evaluate(() => document.querySelector('#capture-text').value), note);

  await p.field('#capture-text', revision);
  await p.click('Save without AI summary');
  await p.wait(() => location.pathname.startsWith('/notes/') && location.pathname !== '/notes/new');
  await p.shows(revision);
  const saved = await p.href();
  await p.go('/notes');
  await p.shows('Lesson Notes');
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
        await voiceActivation(page);
        await voiceRecording(page, process.argv.includes('--voice-cutoff'));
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
