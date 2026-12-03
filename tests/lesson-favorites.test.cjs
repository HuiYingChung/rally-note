const test = require('node:test');
const assert = require('node:assert/strict');
const { database } = require('./memory-database.cjs');
const dbApi = require('../src/lib/db');
const { getLessonFavorites, saveLessonFavorites } = require('../src/lib/lesson-favorites');

function setup(t) {
  const db = database({ appMeta: [{ id: 'seed-marker' }], lessons: [{ id: 'lesson', coach: 'Original Coach', location: 'Original Court' }] });
  t.mock.method(dbApi, 'getDB', async () => db);
  return db;
}

test('existing journals open with empty favorites and saving keeps first spelling and order', async t => {
  const db = setup(t);
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: [], times: [] });
  const coaches = await saveLessonFavorites('coaches', ['  Coach Lin  ', 'LEE', 'coach lin', '   ', 'ＬＥＥ', '王教練']);
  assert.deepEqual(coaches, ['Coach Lin', 'LEE', '王教練']);
  assert.deepEqual(await getLessonFavorites(), { coaches, locations: [], times: [] });
  assert.deepEqual(db.state.lessons.get('lesson'), { id: 'lesson', coach: 'Original Coach', location: 'Original Court' });
  assert.deepEqual(db.state.appMeta.get('seed-marker'), { id: 'seed-marker' });
});

test('each list independently accepts five and an oversize save leaves all lists intact', async t => {
  setup(t);
  const coaches = ['A', 'B', 'C', 'D', 'E'];
  const locations = ['1', '2', '3', '4', '5'];
  const times = ['23:59', '00:00', '08:05', '12:00', '17:30'];
  await Promise.all([saveLessonFavorites('coaches', coaches), saveLessonFavorites('locations', locations), saveLessonFavorites('times', times)]);
  await assert.rejects(saveLessonFavorites('coaches', [...coaches, 'F']), /up to five/);
  await assert.rejects(saveLessonFavorites('locations', [...locations, '6']), /up to five/);
  await assert.rejects(saveLessonFavorites('times', [...times, '09:35']), /up to five/);
  assert.deepEqual(await getLessonFavorites(), { coaches, locations, times });
  await saveLessonFavorites('locations', ['5', 'Court two', '3']);
  await saveLessonFavorites('coaches', [' ']);
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: ['5', 'Court two', '3'], times });
});

test('time favorites preserve minute precision, reject invalid writes and can be edited or removed', async t => {
  const db = setup(t);
  await saveLessonFavorites('times', [' 07:05 ', '19:05', '', '07:05']);
  for (const invalid of ['24:00', '19:60', '12:00:00', '7:05', '07:05 PM']) {
    await assert.rejects(saveLessonFavorites('times', ['08:00', invalid]), /valid time/);
  }
  assert.deepEqual((await getLessonFavorites()).times, ['07:05', '19:05']);
  await saveLessonFavorites('times', ['07:45']);
  assert.deepEqual((await getLessonFavorites()).times, ['07:45']);
  await saveLessonFavorites('times', []);
  assert.deepEqual((await getLessonFavorites()).times, []);
  assert.ok(!db.state.appMeta.has('rally-note:favorite-times'));
});

test('corrupt stored time values are omitted while valid entries remain available', async t => {
  const db = setup(t);
  const id = 'rally-note:favorite-times';
  db.state.appMeta.set(id, { id, favorites: '07:00' });
  assert.deepEqual((await getLessonFavorites()).times, []);
  db.state.appMeta.set(id, { id, favorites: ['08:00', '25:80', ['10:00'], 2000, '08:00', '20:00'] });
  assert.deepEqual((await getLessonFavorites()).times, ['08:00', '20:00']);
});

test('a failed write keeps the previous favorites and can be retried', async t => {
  const db = setup(t);
  await saveLessonFavorites('coaches', ['First']);
  db.failWrite = 'appMeta';
  await assert.rejects(saveLessonFavorites('coaches', ['Edited']), /Write failed/);
  assert.deepEqual((await getLessonFavorites()).coaches, ['First']);
  db.failWrite = '';
  await saveLessonFavorites('coaches', ['Edited']);
  assert.deepEqual((await getLessonFavorites()).coaches, ['Edited']);
});
