const assert = require('node:assert/strict');

async function checkAnswerDraft(p) {
  await p.go('/questions');
  await p.wait(() => !!document.querySelector('section[aria-labelledby="group-open"] article'));
  const wording = await p.evaluate(() => document.querySelector('section[aria-labelledby="group-open"] article h3').innerText);
  const editor = 'form[aria-label="Answer question"] textarea';
  const draft = 'My coach explained the recovery step.';
  await p.click('Answer', wording);
  await p.field(editor, draft);
  for (const status of ['Open', 'Resolved']) {
    await p.click(status, wording);
    await p.wait(() => !document.querySelector('form[aria-label="Answer question"]'));
    await p.click('Answer', wording);
    await p.wait((selector, expected) => document.querySelector(selector)?.value === expected, editor, draft);
  }
  await p.click('Cancel', wording);
  await p.click('Answer', wording);
  await p.wait(selector => document.querySelector(selector)?.value === '', editor);
}

async function checkLessonValidation(p) {
  for (const path of ['/lessons/new', '/lessons/lesson-nov20-2026/reschedule']) {
    await p.go(path);
    await p.field('#date', '');
    await p.click(path.endsWith('/new') ? 'Save lesson' : 'Save changes');
    await p.wait(() => {
      const input = document.activeElement;
      return input?.id === 'date' && input.getAttribute('aria-invalid') === 'true' &&
        document.getElementById(input.getAttribute('aria-describedby'))?.textContent === 'Date is required.';
    });
    assert.match(await p.evaluate(() => document.querySelector('label[for="time"]').textContent), /America\/Chicago/);
  }
  await p.field('#date', '2020-06-20');
  await p.click('Save changes');
  await p.shows('Choose a future date and time');
  assert.match(await p.href(), /\/reschedule/);
}

async function checkDates(p) {
  await p.go('/calendar?month=2026-12');
  await p.wait(() => document.querySelectorAll('a[href^="/calendar?date="]').length === 31);
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('a[href^="/calendar?date="]')].every(link =>
    link.getAttribute('aria-label').startsWith(link.innerText.trim() + ', '))));
  await p.go('/notes/new?date=2028-02-29');
  await p.wait(() => {
    const trigger = document.getElementById('capture-lesson-date');
    if (!trigger) return false;
    trigger.click();
    return true;
  });
  const grid = '[role="group"][aria-label="Note date calendar"]';
  await p.wait(root => {
    const cells = document.querySelectorAll(root + ' button[aria-pressed][tabindex="0"]');
    if (cells.length !== 1 || cells[0].dataset.date !== '2028-02-29') return false;
    cells[0].focus();
    return true;
  }, grid);
  for (const [key, code, expected] of [
    ['ArrowRight', 39, '2028-03-01'], ['ArrowDown', 40, '2028-03-08'], ['ArrowUp', 38, '2028-03-01'], ['ArrowLeft', 37, '2028-02-29'],
  ]) {
    await p.press(key, code);
    await p.wait(day => document.activeElement?.dataset.date === day, expected);
  }
  await p.press('Escape', 27);
  await p.wait(() => document.activeElement?.id === 'capture-lesson-date' &&
    document.activeElement.getAttribute('aria-expanded') === 'false');
  await p.press('Enter', 13);
  await p.wait(root => {
    const date = document.querySelector(root + ' button[aria-pressed][tabindex="0"]');
    if (!date) return false;
    date.focus();
    return true;
  }, grid);
  await p.press('Tab', 9);
  await p.wait(root => !document.activeElement?.closest(root), grid);
}

async function checkCancellationDates(p) {
  await p.go('/calendar');
  await p.shows('Next lesson');
  const samples = [
    ['winter', '2026-12-03T05:30:00Z', 'Wed, Dec 2, 2026'],
    ['summer', '2026-07-03T04:30:00Z', 'Thu, Jul 2, 2026'],
  ];
  await p.evaluate(async rows => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('rally-note');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction(['lessons', 'cancellations'], 'readwrite');
    for (const [id, date] of rows) {
      const lessonId = 'audit-' + id;
      const cancelledAt = Date.parse(date);
      tx.objectStore('lessons').put({ id: lessonId, status: 'cancelled', date: '2027-01-01', time: '12:00',
        timezone: 'America/Chicago', coach: 'Test coach', location: 'Test venue', createdAt: cancelledAt, updatedAt: cancelledAt });
      tx.objectStore('cancellations').put({ id: 'cancellation-' + id, lessonId, sessionDate: '2027-01-01', sessionTime: '12:00', cancelledAt });
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
    db.close();
  }, samples);
  await p.call('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Taipei' });
  try {
    await p.go('/records/cancellations');
    for (const [, , expected] of samples) await p.shows('Cancelled on ' + expected);
    for (const [id, , expected] of samples) {
      await p.go('/lessons/audit-' + id);
      await p.shows('Cancelled on ' + expected);
    }
  } finally {
    await p.call('Emulation.setTimezoneOverride', { timezoneId: '' });
  }
}

async function checkJournalInteractions(p) {
  await checkAnswerDraft(p);
  await checkLessonValidation(p);
  await checkDates(p);
  await checkCancellationDates(p);
  console.log('PASS answer drafts across both status changes, lesson form errors, future rescheduling, keyboard dates and Chicago cancellation dates');
}

module.exports = { checkJournalInteractions };
