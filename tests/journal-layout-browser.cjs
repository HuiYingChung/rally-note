const assert = require('node:assert/strict');

const session = '/lessons/lesson-nov20-2026';
const note = '/notes/note-nov06-doubles';
const linkedQuestion = '/questions/new?sourceNoteId=note-nov06-doubles&fromConcept=1';

// Each entry waits for content specific to that route before measuring it.
const routes = [
  ['/calendar', 'Calendar', 'button[aria-label="Next month"]'],
  ['/records', 'Lessons', 'a.record-row'],
  ['/notes', 'Notes', 'a.note-row'],
  ['/questions', 'My Questions', 'article'],
  ['/settings', 'Settings', '#add-coaches'],
  ['/calendar?date=2020-01-15', 'Wed, Jan 15, 2020', '.empty-state'],
  ['/records?status=scheduled', 'Lessons', 'a.record-row'],
  ['/records/cancellations', 'Cancellation History', '.empty-state'],
  ['/notes?topic=topic-doublesdefence', 'Notes', 'a.note-row'],
  ['/questions?sourceNoteId=note-nov06-doubles', 'My Questions', 'article'],
  ['/lessons/new', 'Add a Lesson', '#coach'],
  [session, 'Lesson Record', 'a[href*="/reschedule"]'],
  [session + '/reschedule', 'Reschedule Lesson', '#location'],
  [session + '/cancel', 'Record Cancellation', '#reason'],
  [session + '/brief', 'Next Lesson Brief', 'section'],
  [note, 'Lesson Note', '.pilot-personal'],
  [note + '/concept', 'Related Concept', 'main a.btn-primary'],
  ['/topics/topic-doublesdefence', 'Learning Topic', 'article'],
  ['/questions/new', 'Add a question', '#coach-wording'],
  [linkedQuestion, 'My Question', '#coach-wording'],
  ['/layout-test-missing-page', 'Page not found', 'main a'],
];

function geometry() {
  const page = document.querySelector('main.page-content');
  const screen = document.querySelector('.device-screen');
  const framed = Boolean(screen?.clientHeight);
  const statusBar = document.querySelector('.device-status');
  const rect = el => {
    const { x, y, right, bottom, width } = el.getBoundingClientRect();
    return { x, y: y + (framed ? screen.scrollTop : scrollY), right, bottom, width };
  };
  const logos = [...document.querySelectorAll('.pilot-wordmark')].filter(el => el.getClientRects().length);
  const frame = rect(page), title = rect(page.querySelector('h1'));
  const nav = document.querySelector('.tab-bar');
  const escaped = [...page.querySelectorAll('input, textarea, select, button, fieldset, a, h1, h2, h3')]
    .filter(el => el.getClientRects().length && !el.closest('.sr-only'))
    .filter(el => {
      const box = rect(el);
      return box.width > 1 && (box.x < frame.x - 1 || box.right > frame.right + 1);
    }).map(el => el.id || el.textContent.trim().slice(0, 35) || el.tagName);
  const firstContent = page.querySelector('main div:has(> button[aria-label="Previous month"]), main .btn-primary');
  const headingLayout = page.matches('.recovery-screen, .pilot-detail') ? 'special' :
    page.firstElementChild?.matches('.back-link') ? 'back' : 'plain';
  return { frame, title, firstContent: firstContent && rect(firstContent), logos: logos.map(rect), nav: nav && rect(nav),
    path: location.pathname, headingLayout, framed, statusVisible: Boolean(statusBar?.getClientRects().length),
    viewportBottom: framed ? rect(screen).bottom : innerHeight,
    overflow: document.documentElement.scrollWidth > innerWidth || (framed && screen.scrollWidth > screen.clientWidth), escaped };
}

async function checkUnframedViewport(p, width, touch) {
  await p.call('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: touch });
  if (touch) await p.call('Emulation.setTouchEmulationEnabled', { enabled: true });
  const input = touch ? '(pointer: coarse) and (hover: none)' : '(pointer: fine) and (hover: hover)';
  assert.ok(await p.evaluate(query => matchMedia(query).matches, input), 'Expected test input ' + input);
  const { framed, statusVisible, nav, viewportBottom } = await p.evaluate(geometry);
  assert.ok(!framed && !statusVisible && Math.abs(nav.bottom - viewportBottom) <= 1,
    'Narrow windows and touch tablets should use the full viewport at ' + width + 'px');
}

async function runJournalLayoutCases(p) {
  const failures = [];
  await p.go('/calendar');
  await p.wait(() => Boolean(document.querySelector('button[aria-label="Next month"]')));
  // Run all mouse checks first. Disabling touch emulation restores the host's physical inputs.
  await checkUnframedViewport(p, 899, false);
  for (const height of [520, 720, 1080]) {
    await p.call('Emulation.setDeviceMetricsOverride', { width: 1280, height, deviceScaleFactor: 1, mobile: false });
    const { bodyRatio, displayRatio, fits, layoutWidth, gutters } = await p.evaluate(() => {
      const body = document.querySelector('.device-frame').getBoundingClientRect();
      const status = document.querySelector('.device-status').getBoundingClientRect();
      const screen = document.querySelector('.device-screen');
      const content = screen.getBoundingClientRect();
      const page = getComputedStyle(screen.querySelector('main.page-content'));
      return { bodyRatio: body.height / body.width, displayRatio: (content.bottom - status.top) / content.width,
        fits: body.top >= 0 && body.bottom <= innerHeight, layoutWidth: screen.clientWidth,
        gutters: [page.paddingInlineStart, page.paddingInlineEnd] };
    });
    assert.ok(Math.abs(bodyRatio - 2.09) < .01 && Math.abs(displayRatio - 2.17) < .02,
      'Handset and display proportions at height ' + height + ': ' + [bodyRatio, displayRatio]);
    assert.ok(fits && layoutWidth >= 320, 'Complete phone and usable layout at height ' + height);
    assert.deepEqual(gutters, ['16px', '16px'], 'App content gutters inside the desktop phone');
  }
  for (const width of [1100, 320]) {
    await p.call('Emulation.setDeviceMetricsOverride', { width, height: 830, deviceScaleFactor: 1, mobile: width < 500 });
    if (width === 320) await p.call('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (width === 1100) {
      await p.wait(() => {
        const bar = document.querySelector('.device-status');
        const clock = bar?.querySelector('time');
        const stamp = Date.parse(clock?.dateTime);
        return Math.abs(Date.now() - stamp) < 60_000 &&
          clock.textContent === new Date(stamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) &&
          ['wifi', 'battery'].every(name => bar.querySelector('[data-indicator="' + name + '"]')?.getClientRects().length);
      });
    }
    let baseline, views = 0;
    const headingTop = new Map();
    const issues = [];
    async function check(name, heading, selector) {
      await p.wait((text, ready) => document.querySelector('main h1')?.textContent === text &&
        Boolean(document.querySelector(ready)?.getClientRects().length), heading, selector);
      const measure = await p.evaluate(geometry);
      baseline ||= measure;
      const differs = (a, b) => Math.abs(a - b) > 1;
      const { frame, title, logos, nav } = measure;
      if (measure.framed !== (width === 1100) || measure.statusVisible !== measure.framed) issues.push(name + ': desktop frame or status bar visibility');
      if (logos.length !== 1 || differs(logos[0].x, baseline.title.x) || differs(logos[0].y, baseline.logos[0].y)) issues.push(name + ': masthead ' + JSON.stringify(logos));
      if (differs(frame.x, baseline.frame.x) || differs(frame.right, baseline.frame.right) || differs(title.x, baseline.title.x)) issues.push(name + ': content edges');
      if (measure.headingLayout !== 'special') {
        if (!headingTop.has(measure.headingLayout)) headingTop.set(measure.headingLayout, title.y);
        if (differs(title.y, headingTop.get(measure.headingLayout))) issues.push(name + ': heading top ' + title.y);
      }
      const fullScreenForm = /^\/(?:notes\/new|questions\/new|lessons\/(?:new|[^/]+\/(?:reschedule|cancel)))$/.test(measure.path);
      if (Boolean(nav) === fullScreenForm) issues.push(name + ': navigation visibility');
      if (nav && (differs(nav.x, frame.x) || differs(nav.right, frame.right) || differs(nav.bottom, measure.viewportBottom))) issues.push(name + ': navigation');
      if (measure.overflow || measure.escaped.length) issues.push(name + ': overflow ' + measure.escaped.join(', '));
      if (['/calendar', '/records', '/notes', '/questions'].includes(name) &&
          (differs(title.y, baseline.title.y) || differs(measure.firstContent.y, baseline.firstContent.y))) issues.push(name + ': primary tab vertical alignment');
      views++;
    }
    for (const [path, title, ready] of routes) {
      await p.go(path);
      await check(path, title, ready);
      const pathTitle = path.startsWith('/calendar?') ? 'Calendar' :
        path.startsWith('/questions/new') ? 'Add a Question' : title;
      if (path !== '/layout-test-missing-page') {
        await p.wait(expected => document.title === expected + ' | RallyNote', pathTitle);
      }
    }
    await p.evaluate(() => { location.assign('/'); });
    await p.wait(() => location.pathname === '/calendar');
    await check('Home redirect', 'Calendar', 'button[aria-label="Next month"]');
    await p.go('/questions');
    await p.click('Answer'); await check('Record answer', 'My Questions', 'form[aria-label="Answer question"] textarea');
    await p.click('Cancel');
    await p.click('Tie to a lesson'); await check('Tie question calendar', 'My Questions', 'form[aria-label="Tie to a lesson"] [role="group"]');
    // Old bookmarks can still open the source result stored alongside their draft.
    await p.go(linkedQuestion);
    await p.wait(() => !!document.querySelector('#coach-wording'));
    await p.evaluate(() => {
      const noteId = 'note-nov06-doubles';
      const key = 'rally-note:question-draft:' + JSON.stringify([noteId, '/notes/' + noteId + '/concept']);
      const draft = JSON.parse(sessionStorage.getItem(key));
      draft.checked = { wording: 'Where should I stand?', result: { outcome: 'insufficient_evidence' } };
      sessionStorage.setItem(key, JSON.stringify(draft));
    });
    await p.go(linkedQuestion + '&view=source'); await check('Bookmarked source result', 'Source Check', 'main h2');
    await p.go(note);
    await p.click('Edit note'); await check('Edit note', 'Lesson Note', '#edit-note');
    await p.go('/notes/new');
    await check('Capture', 'Create a Note', '#capture-text');
    await p.field('#capture-text', 'My backhand return landed short. My coach said to contact the shuttle earlier.');
    await p.click('Chat with your AI tutor (optional)');
    await check('Tutor', 'Chat with your AI tutor', '#tutor-composer');
    await p.click('Cancel chat');
    await p.click('Generate AI summary'); await check('Draft review', 'Review AI draft', '#capture-topics');
    await p.click('Cancel note'); await check('Discard confirmation', 'Discard this note?', '.btn-danger');
    await p.click('Discard note');
    await p.wait(() => location.pathname !== '/notes/new');
    failures.push(...issues.map(issue => width + 'px ' + issue));
    if (issues.length === 0) console.log('PASS shared content, masthead, headings, navigation and horizontal bounds on ' + views + ' views at ' + width + 'px');
  }
  await p.go('/calendar');
  await p.wait(() => Boolean(document.querySelector('button[aria-label="Next month"]')));
  await checkUnframedViewport(p, 1024, true);
  assert.deepEqual(failures, [], 'Cross-page layout differences');
}

module.exports = { runJournalLayoutCases };
