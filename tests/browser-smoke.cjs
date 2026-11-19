// Run against a locally started production build with Node 22+ and a Chromium
// browser. Example: node tests/browser-smoke.cjs http://127.0.0.1:3210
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
  const pending = new Map();
  const errors = [], blocked = [];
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
    } else if (message.method === 'Network.responseReceived') {
      const { type, response } = message.params;
      if (['Script', 'Stylesheet'].includes(type) && response.status >= 400) errors.push('HTTP ' + response.status + ' ' + response.url);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      errors.push(detail.exception?.description || detail.text);
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      // Navigating away can invalidate a previously paused resource request.
      const logUnexpected = error => { if (!/Invalid InterceptionId|not found/i.test(error.message)) errors.push(error.message); };
      if (new URL(request.url).origin === origin) void call('Fetch.continueRequest', { requestId }).catch(logUnexpected);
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
  return { go, shows, click, field, evaluate, wait, href, close: () => socket.close(), errors, blocked };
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
  await p.click('View', 'Smoke court');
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
  await p.click('Resolved', wording);
  await p.wait(w => [...document.querySelectorAll('article')].find(a => a.textContent.includes(w))?.querySelector('button[aria-pressed="true"]')?.textContent.trim() === 'Resolved', wording);
  await p.click('Remove from list', wording);
  await p.shows('Kept as resolved in lesson notes.');
  await p.go(source);
  await p.shows(wording);
  await p.wait(w => [...document.querySelectorAll('.status-resolved')].some(s => s.parentElement.innerText.includes(w)), wording);
  await p.go('/questions');
  await p.click('Undo');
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

async function main() {
  const base = new URL(process.argv[2] || 'http://127.0.0.1:3000');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.protocol !== 'http:') throw Error('Use a local HTTP test server.');
  const executable = await chromePath();
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'rallynote-smoke-'));
  let browser, page;
  try {
    browser = spawn(executable, ['--headless=new', '--disable-extensions', '--disable-background-networking', '--disable-sync',
      '--no-first-run', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + profile, 'about:blank'],
      { windowsHide: true, stdio: 'ignore' });
    const port = await until(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0], 'Chrome debugging port');
    const tab = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
    page = await pageDriver(tab.webSocketDebuggerUrl, base.origin);
    try { await scenarios(page); }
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
