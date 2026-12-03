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
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: [] });
  const coaches = await saveLessonFavorites('coaches', ['  Coach Lin  ', 'LEE', 'coach lin', '   ', 'ＬＥＥ', '王教練']);
  assert.deepEqual(coaches, ['Coach Lin', 'LEE', '王教練']);
  assert.deepEqual(await getLessonFavorites(), { coaches, locations: [] });
  assert.deepEqual(db.state.lessons.get('lesson'), { id: 'lesson', coach: 'Original Coach', location: 'Original Court' });
  assert.deepEqual(db.state.appMeta.get('seed-marker'), { id: 'seed-marker' });
});

test('each list accepts five and an oversize save leaves both previously saved lists intact', async t => {
  setup(t);
  const coaches = ['A', 'B', 'C', 'D', 'E'];
  const locations = ['1', '2', '3', '4', '5'];
  await Promise.all([saveLessonFavorites('coaches', coaches), saveLessonFavorites('locations', locations)]);
  await assert.rejects(saveLessonFavorites('coaches', [...coaches, 'F']), /up to five/);
  await assert.rejects(saveLessonFavorites('locations', [...locations, '6']), /up to five/);
  assert.deepEqual(await getLessonFavorites(), { coaches, locations });
  await saveLessonFavorites('locations', ['5', 'Court two', '3']);
  await saveLessonFavorites('coaches', [' ']);
  assert.deepEqual(await getLessonFavorites(), { coaches: [], locations: ['5', 'Court two', '3'] });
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
