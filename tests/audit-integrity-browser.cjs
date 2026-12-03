const assert = require('node:assert/strict');

// These IDs and records belong only to the disposable browser profile.
async function runJournalIntegrityCases(a, b) {
  const notePath = '/notes/integrity-note';
  const lessonPath = '/lessons/integrity-lesson';
  const original = 'A magenta shuttle from an earlier voice note.';
  const question = 'Which foot starts the recovery?';
  await a.go('/notes');
  await a.wait(() => !!document.querySelector('#notes-search'));
  await a.evaluate(async (original, question) => {
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('rally-note');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(['lessonNotes', 'lessons', 'coachQuestions'], 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        const stamps = { createdAt: 1, updatedAt: 1 };
        tx.objectStore('lessonNotes').add({ id: 'integrity-note', lessonId: '', date: '2018-03-18', kind: 'regular',
          originalText: '', acceptedTranscript: original, practiceTopics: '', coachReminders: '', topicIds: [], ...stamps });
        tx.objectStore('lessons').add({ id: 'integrity-lesson', date: '2099-04-01', time: '10:00', timezone: 'America/Chicago',
          coach: 'Practice Coach', location: 'Practice Court', status: 'scheduled', ...stamps });
        tx.objectStore('coachQuestions').add({ id: 'integrity-question', wording: question,
          targetLessonId: 'integrity-lesson', status: 'open', listVisible: true, ...stamps });
      };
    });
  }, original, question);

  async function openEditors() {
    for (const page of [a, b]) {
      await page.go(notePath);
      await page.click('Edit note');
      await page.wait(() => !!document.querySelector('#edit-note'));
    }
  }

  const firstText = 'I practiced my backhand.';
  const secondReminder = 'Keep the racket up.';
  await openEditors();
  await a.field('#edit-note', firstText);
  await a.click('Save changes');
  await a.wait(text => document.querySelector('.pilot-personal .pilot-note-text')?.innerText === text, firstText);
  await b.field('#edit-reminders', secondReminder);
  await b.click('Save changes');
  await b.shows('Another tab saved changes');
  assert.equal(await b.evaluate(() => document.querySelector('#edit-note').value), firstText);
  assert.equal(await b.evaluate(() => document.querySelector('#edit-reminders').value), secondReminder);
  await b.click('Save reviewed edits');
  await b.wait(text => document.querySelector('.pilot-summary')?.innerText.includes(text), secondReminder);
  await a.go(notePath);
  await a.shows(secondReminder);
  await a.shows(firstText);

  const firstRevision = 'Recovery from the first editor.';
  const secondRevision = 'Recovery from the second editor.';
  await openEditors();
  await a.field('#edit-note', firstRevision);
  await b.field('#edit-note', secondRevision);
  await a.click('Save changes');
  await a.wait(text => document.querySelector('.pilot-personal .pilot-note-text')?.innerText === text, firstRevision);
  await b.click('Save changes');
  await b.shows('Another tab saved changes');
  await b.wait(text => document.querySelector('[aria-label="Latest saved version"]')?.innerText.includes(text), firstRevision);
  assert.equal(await b.evaluate(() => document.querySelector('#edit-note').value), secondRevision);
  await b.click('Save reviewed edits');
  await b.wait(text => document.querySelector('.pilot-personal .pilot-note-text')?.innerText === text, secondRevision);
  await a.go(notePath);
  await a.shows(secondRevision);
  await a.go('/notes?date=2018-03-18');
  await a.shows(secondRevision);
  await a.field('#notes-search', 'magenta');
  await a.shows('No notes match these filters.');

  await a.go(lessonPath + '/cancel');
  await a.shows('Apr 1, 2099');
  await b.go(lessonPath + '/reschedule');
  await b.field('#date', '2099-04-06');
  await b.click('Save changes');
  await b.wait(() => document.querySelector('h1')?.innerText === 'Lesson Record');
  await b.shows('Apr 6, 2099');
  await a.click('Save cancellation');
  await a.shows('This lesson changed');
  await a.shows('Apr 6, 2099');
  await b.go(lessonPath);
  await b.shows('Reschedule');
  await a.click('Save cancellation');
  await a.click('View cancellation note');
  await a.shows('Archived questions');
  await a.shows(question);
  await a.shows('Open at cancellation');
  console.log('PASS two editors retain independent fields and review competing text; edited legacy words leave search; revised cancellations require confirmation and show their archived question.');
}

module.exports = { runJournalIntegrityCases };
