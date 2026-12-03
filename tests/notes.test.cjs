const test = require('node:test');
const assert = require('node:assert/strict');
const { isCalendarDate, monthDays, shiftMonth, filterLessonNotes, sortLessonNotes, noteDate, noteTime, indexNoteArchives, noteTextError } = require('../src/lib/noteViews');
const { safeReturn, withReturn } = require('../src/lib/navigation');
const { returnLabel } = require('../src/lib/navigation-label');

test('calendar changes year and handles February and a six-week month', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(monthDays('2024-02').days.length, 29);
  assert.equal(monthDays('2026-02').days.length, 28);
  assert.deepEqual(monthDays('2026-08').days.slice(-2), ['2026-08-30','2026-08-31']);
  assert.equal(monthDays('2026-08').firstWeekday, 6);
  assert.equal(isCalendarDate('2026-02-29'), false);
  assert.equal(isCalendarDate('2024-02-29'), true);
  assert.equal(isCalendarDate('cancelled'), false);
});

test('Notes lists both sessions and multiple notes on one date, with a distinct cancelled filter', () => {
  const lessons = new Map([['a',{date:'2026-11-17'}],['b',{date:'2026-11-17'}],['c',{date:'2026-11-20'}]]);
  const notes = [
    {id:'a1',lessonId:'a',kind:'regular'}, {id:'b1',lessonId:'b',kind:'regular'},
    {id:'a2',lessonId:'a',kind:'regular'}, {id:'c1',lessonId:'c',kind:'cancelled'},
  ];
  const ids = (items, date, id) => filterLessonNotes(items, lessons, date, id).map(n=>n.id);
  assert.deepEqual(ids(notes,'2026-11-17'), ['a1','b1','a2']);
  assert.deepEqual(ids(notes,'2026-11-17','a'), ['a1','a2']);
  assert.deepEqual(ids(notes,'cancelled'), ['c1']);
  assert.deepEqual(ids(notes,'2026-11-18'), []);
  assert.deepEqual(ids(notes.slice(1),'2026-11-17'), ['b1','a2']);
  assert.deepEqual(ids(notes.slice(0,3),'cancelled'), []);
});

test('cancelled personal notes may be blank and regular notes require meaningful text', () => {
  assert.ok(noteTextError('regular', ' \t\n '));
  assert.equal(noteTextError('regular', 'Keep the racket high.'), '');
  assert.equal(noteTextError('cancelled', ''), '');
});

test('cancelled notes display, filter and sort by the archived session date and time', () => {
  const lessons = new Map([['moved', { date: '2026-11-24', time: '18:00' }], ['other', { date: '2026-11-03', time: '14:00' }]]);
  const archive = { id: 'archive', kind: 'cancelled', lessonId: 'moved', createdAt: 1 };
  const regular = { id: 'regular', kind: 'regular', lessonId: 'moved', createdAt: 1 };
  const earlier = { id: 'earlier', kind: 'regular', lessonId: 'other', createdAt: 1 };
  const archives = indexNoteArchives([{ archiveNoteId: 'archive', lessonId: 'moved', sessionDate: '2026-11-03', sessionTime: '09:00' }]);
  const notes = [archive, regular, earlier];
  assert.equal(noteDate(archive, lessons, archives), '2026-11-03');
  assert.equal(noteTime(archive, lessons, archives), '09:00');
  assert.deepEqual(sortLessonNotes(notes, lessons, archives), [regular, earlier, archive]);
  assert.deepEqual(filterLessonNotes(notes, lessons, '2026-11-03', 'moved', archives), [archive]);
  assert.deepEqual(filterLessonNotes(notes, lessons, '2026-11-24', 'moved', archives), [regular]);
  assert.deepEqual(filterLessonNotes(notes, lessons, 'cancelled', 'moved', archives), [archive]);
  assert.equal(noteDate(archive, lessons), '2026-11-24');
  assert.equal(noteTime(archive, lessons), '18:00');
});

test('return from a topic or historical note preserves the exact initiating Notes query', () => {
  const list = '/notes?date=2026-11-17&lessonId=morning';
  const topic = withReturn('/topics/topic-doublesdefence', list);
  const detail = withReturn('/notes/a', topic);
  const extract = url => new URL(url, 'https://local.invalid').searchParams.get('from');
  assert.equal(extract(detail), topic);
  assert.equal(extract(topic), list);
  assert.equal(returnLabel(topic), 'Back to Learning Topic');
  assert.equal(returnLabel('/records/cancellations?from=%2Frecords'), 'Back to Cancellation History');
  assert.equal(safeReturn('//other.invalid', '/notes'), '/notes');
});

test('newest lesson and session time come first, with stable ordering for same-session notes', () => {
  const lessons = new Map([
    ['nov6',{date:'2026-11-06',time:'10:00'}], ['nov13',{date:'2026-11-13',time:'10:00'}],
    ['am',{date:'2026-11-17',time:'10:00'}], ['pm',{date:'2026-11-17',time:'18:00'}],
  ]);
  const notes = [
    {id:'old',lessonId:'nov6',createdAt:10}, {id:'next',lessonId:'nov13',createdAt:10},
    {id:'z',lessonId:'pm',createdAt:4}, {id:'a',lessonId:'pm',createdAt:4},
    {id:'later',lessonId:'pm',createdAt:5}, {id:'morning',lessonId:'am',createdAt:999},
  ];
  assert.deepEqual(sortLessonNotes(notes, lessons).map(n => n.id), ['later','a','z','morning','next','old']);
  assert.equal(notes[0].id, 'old');
});
