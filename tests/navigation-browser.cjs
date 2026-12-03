const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { checkJournalInteractions } = require('./journal-interactions-browser.cjs');

// Sample at paint boundaries. DOM mutations that are replaced before the next
// frame do not constitute a visible flash.
function startSampling(selector) {
  const visible = element => element?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const source = [...document.querySelectorAll(selector)].find(visible);
  if (!source) throw Error('Missing departing content: ' + selector);
  const text = source.innerText;
  const frames = [];
  let handle;
  function sample() {
    const path = location.pathname + location.search;
    const pending = visible(document.querySelector('[data-navigation-pending]')) || false;
    const outgoing = [...document.querySelectorAll(selector)].some(node => visible(node) && node.innerText === text);
    const page = [...document.querySelectorAll('.page-content')].find(visible);
    const heading = page?.querySelector('h1')?.innerText || '';
    const blank = !page?.innerText.trim() && !pending;
    const loadingOnly = /^Loading(?:…|\.\.\.)$/i.test(page?.innerText.trim() || '');
    const activeTab = document.querySelector('nav[aria-label="Main navigation"] a[aria-current="page"]')?.pathname;
    const state = { path, pending, outgoing, heading, blank, loadingOnly, activeTab };
    if (JSON.stringify(state) !== JSON.stringify(frames.at(-1))) frames.push(state);
    handle = requestAnimationFrame(sample);
  }
  window.finishNavigationSample = () => {
    cancelAnimationFrame(handle);
    return frames;
  };
  sample();
}

// Hold destination route requests including prefetch until the test releases
// them. Fast cached navigations are exercised separately without interception.
function holdRoute(pathname) {
  const original = window.fetch;
  let release;
  const gate = new Promise(done => { release = done; });
  window.navigationGate = { intercepted: false, release };
  window.fetch = async function(input, init) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (url.origin === location.origin && url.pathname === pathname &&
        (headers.get('rsc') === '1' || url.searchParams.has('_rsc'))) {
      window.navigationGate.intercepted = true;
      await gate;
    }
    return original.call(window, input, init);
  };
}

async function checkFrameScrollHistory(p) {
  await p.call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 520, deviceScaleFactor: 1, mobile: false });
  try {
    await p.go('/settings');
    await p.shows('Favorite coaches');
    async function scrollDown() {
      const offset = await p.evaluate(() => {
        const screen = document.querySelector('.device-screen');
        screen.scrollTop = screen.scrollHeight;
        return screen.scrollTop;
      });
      assert.ok(offset > 0, 'Desktop history test needs an overflowing page');
      return offset;
    }
    const waitPosition = offset => p.wait(top => Math.abs(document.querySelector('.device-screen').scrollTop - top) <= 1, offset);
    const settingsOffset = await scrollDown();
    await p.click('Notes');
    await p.shows('Doubles defence. I kept drifting');
    await waitPosition(0);
    const notesOffset = await scrollDown();
    await p.evaluate(() => history.back());
    await p.shows('Favorite coaches');
    await waitPosition(settingsOffset);
    await p.evaluate(() => history.forward());
    await p.shows('Doubles defence. I kept drifting');
    await waitPosition(notesOffset);
  } finally {
    await p.call('Emulation.clearDeviceMetricsOverride');
  }
  console.log('PASS desktop frame opens a new tab at the top and restores both history entries');
}

async function runNavigationCases(p) {
  let count = 0;
  let loadingStates = 0;
  const click = text => () => p.click(text);
  function follow(selector) {
    return () => p.wait(sel => {
      const link = document.querySelector(sel);
      if (!link) return false;
      link.click();
      return true;
    }, selector);
  }
  // For same-title detail pages the source selector identifies the record data.
  async function check(action, heading, { old = 'main h1', data, slow = false } = {}) {
    const from = await p.href();
    await p.evaluate(startSampling, old);
    await action();
    if (slow) {
      try {
        await p.wait(() => window.navigationGate.intercepted);
        await delay(400);
      } finally {
        await p.evaluate(() => window.navigationGate.release());
      }
    }
    await p.wait((previous, title, detail) => {
      const main = document.querySelector('main');
      return location.pathname + location.search !== previous && main?.querySelector('h1')?.innerText === title &&
        (!detail || main.innerText.includes(detail));
    }, from, heading, data);
    const to = await p.href();
    const frames = await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(() => resolve(window.finishNavigationSample())))));
    const description = from + ' → ' + to;
    assert.ok(frames.some(frame => frame.path === to && frame.heading === heading), 'Missing destination frame: ' + description);
    for (const frame of frames) {
      if (frame.path === to || frame.pending) assert.ok(!frame.outgoing, 'Stale content: ' + description + ' ' + JSON.stringify(frame));
    }
    if (slow) {
      const waiting = frames.filter(frame => frame.pending);
      assert.ok(waiting.length, 'No visible feedback for a held tab navigation: ' + description);
      assert.ok(waiting.every(frame => frame.activeTab === to), 'Tab highlight points at the previous page: ' + description);
    }
    const arrived = frames.findIndex(frame => frame.path === to && frame.heading === heading);
    assert.ok(!frames.some(frame => frame.blank), 'Page content and navigation feedback both disappeared: ' + description);
    assert.ok(!frames.slice(arrived).some(frame => frame.loadingOnly), 'Destination disappeared: ' + description);
    loadingStates += frames.filter(frame => frame.loadingOnly).length;
    count++;
  }

  for (const [from, to, title] of [['/questions', '/notes', 'Notes'], ['/notes', '/questions', 'My Questions']]) {
    const { identifier } = await p.call('Page.addScriptToEvaluateOnNewDocument', {
      source: '(' + holdRoute.toString() + ')(' + JSON.stringify(to) + ')',
    });
    try {
      await p.go(from);
      await p.wait(() => !!document.querySelector('main .note-row, main article'));
      await p.evaluate(() => {
        const screen = document.querySelector('.device-screen');
        const scroller = screen?.clientHeight ? screen : document.scrollingElement;
        scroller.scrollTop = scroller.scrollHeight;
      });
      await check(follow('nav[aria-label="Main navigation"] a[href="' + to + '"]'), title, { slow: true });
    } finally {
      await p.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  }

  const home = await p.evaluate(() => location.origin + '/');
  await p.call('Page.navigate', { url: home });
  await p.wait(() => location.pathname === '/calendar');
  await p.shows('Next lesson');
  await check(click('Settings'), 'Settings', { data: 'Favorite coaches' });
  await check(() => p.evaluate(() => history.back()), 'Calendar');
  const day = await p.evaluate(() => {
    const link = document.querySelector('a[aria-current="date"]');
    const date = new URL(link.href).searchParams.get('date');
    return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  });
  await check(follow('a[aria-current="date"]'), day);
  await check(click('Add a Lesson'), 'Add a Lesson');
  await check(click('Cancel'), day);
  await check(click('Create a Note'), 'Create a Note');
  await check(click('Cancel note'), day);
  await check(click('Lessons'), 'Lessons');
  await check(click('View cancellation history'), 'Cancellation History');
  await check(click('Back to Lessons'), 'Lessons');
  await check(follow('a.record-row[href^="/lessons/lesson-nov20-2026?"]'), 'Lesson Record');
  await check(click('Reschedule'), 'Reschedule Lesson');
  await check(click('Save changes'), 'Lesson Record');
  await check(click('Cancel lesson'), 'Record Cancellation');
  await check(click('Keep lesson'), 'Lesson Record');

  // Production links support bookmarkable internal return paths, including
  // navigation between two records under the same dynamic route.
  const first = '/notes/note-oct30-shortserve';
  const second = '/notes/note-nov06-doubles';
  await p.go(second + '?from=' + encodeURIComponent(first));
  await p.shows('Doubles defence. I kept drifting');
  await check(click('Back to Lesson Note'), 'Lesson Note', { old: '.pilot-personal p', data: 'Practiced short serve' });
  await check(click('Find related concepts'), 'Related Concept');
  await check(click('Add a question'), 'My Question');
  await check(click('Cancel'), 'Related Concept');
  await check(click('My Questions'), 'My Questions');
  await check(click('Add a question'), 'Add a question');
  await check(click('Cancel'), 'My Questions');
  await check(click('Notes'), 'Notes');
  await check(click('My Questions'), 'My Questions');

  await p.go('/questions?sourceNoteId=note-nov06-doubles');
  await p.shows('Resolved (0)');
  await check(click('Show all'), 'My Questions', { old: '#group-resolved', data: 'Resolved (1)' });

  await p.go('/topics/topic-shortserve');
  await p.shows('View next lesson brief');
  await check(click('View next lesson brief'), 'Next Lesson Brief');
  await check(click('Back to Learning Topic'), 'Learning Topic', { data: 'Short serve' });
  console.log('PASS ' + count + ' sampled navigations across calendar, settings, lessons, notes, topics and questions; ' +
    loadingStates + ' intermediate loading-only states and zero blank states');
  await checkFrameScrollHistory(p);
  await checkJournalInteractions(p);
}

module.exports = { runNavigationCases };
