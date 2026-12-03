const test = require('node:test');
const assert = require('node:assert/strict');
const { effectiveLessonStatus, lessonStartMs, nextScheduledLesson, toLocalDate } = require('../src/lib/clock');
const { calendarDays, filterRecords, recordDateOptions, validDateFilter } = require('../src/lib/lesson-calendar');
const { applyReschedule } = require('../src/lib/lesson-updates');
const { safeReturn, withReturn } = require('../src/lib/navigation');

const make = (id, changes = {}) => ({id, date: '2026-11-20', time:'10:00', timezone:'America/Chicago',
  coach:'Coach Morgan', location:'North Court 2', status:'scheduled', createdAt:1, updatedAt:1, ...changes});
const note = (lessonId, fields = {}) => ({id:'note-' + lessonId, lessonId, kind:'regular', ...fields});

test('zone-aware upcoming schedule and eligibility at the actual lesson time', () => {
  const chi=make('chi'), la=make('la',{timezone:'America/Los_Angeles'}), closed=make('off',{status:'cancelled'});
  assert.equal(new Date(lessonStartMs(chi)).toISOString(), '2026-11-20T16:00:00.000Z');
  assert.equal(new Date(lessonStartMs(la)).toISOString(), '2026-11-20T18:00:00.000Z');
  const at = new Date('2026-11-20T16:00Z');
  assert.equal(effectiveLessonStatus(chi, at),'completed');
  assert.equal(effectiveLessonStatus(closed, at),'cancelled');
  assert.equal(nextScheduledLesson([chi, closed, la], at).id,'la');
  assert.equal(toLocalDate(new Date('2026-11-20T02:00Z')),'2026-11-19');
});

test('Chicago DST distinguishes missing spring times and repeated autumn times', () => {
  assert.ok(Number.isNaN(lessonStartMs(make('spring',{date:'2026-03-08',time:'02:30'}))));
  assert.equal(new Date(lessonStartMs(make('fall',{date:'2026-11-01',time:'01:30'}))).toISOString(),'2026-11-01T06:30:00.000Z');
  assert.equal(new Date(lessonStartMs(make('summer',{date:'2026-07-09'}))).toISOString(),'2026-07-09T15:00:00.000Z');
  assert.ok(Number.isNaN(lessonStartMs(make('bad',{date:'2026-02-31'}))));
});

test('calendar counts completed sessions and ignores cancellations and their generated archive notes', () => {
  const first = make('morning'), second = make('evening', {time:'18:00'});
  const cancelled = make('cancelled', {status:'cancelled'}), archive = note('cancelled', {kind:'cancelled'});
  const at = new Date('2026-11-20T17:00Z');
  assert.equal(calendarDays([cancelled], [archive], at).size, 0);
  const day = calendarDays([first, second, cancelled], [note('morning'), archive], at).get(first.date);
  assert.equal(day.completed, 1);
  assert.deepEqual(day.lessons.map(l => l.id), ['morning','evening']);
  assert.deepEqual(day.notes.map(n => n.id), ['note-morning']);
  assert.equal(calendarDays([first, second, cancelled], [], new Date('2026-11-22T00:00Z')).get(first.date).completed, 2);
  assert.equal(calendarDays([second], [], at).get(first.date).completed, 0);
});

test('standalone notes occupy their chosen date independently of lessons', () => {
  const session = make('morning');
  const written = note('', {date:'2026-11-22', createdAt:Date.parse('2026-11-25T16:00Z')});
  const days = calendarDays([session], [written, note(session.id)], new Date('2026-11-28T00:00Z'));
  assert.deepEqual(days.get(written.date), { lessons: [], completed: 0, notes: [written] });
  assert.equal(days.get(session.date).notes[0].lessonId, session.id);
});

test('Records intersects exact date/month with effective status and scales outside fixture months', () => {
  const a=make('morning'),b=make('evening',{time:'18:00'}),future=make('later',{date:'2027-02-05'});
  const at=new Date('2026-11-20T17:00Z'), all=[a,b,future];
  assert.deepEqual(filterRecords(all,a.date,'scheduled',at).map(l=>l.id),['evening']);
  assert.deepEqual(filterRecords(all,'2026-11','completed',at).map(l=>l.id),['morning']);
  assert.deepEqual(filterRecords(all,'','',at).map(l=>l.id),['later','evening','morning']);
  assert.equal(validDateFilter('2026-02-31'),'');
});

test('Lessons offers six ranges, clamps leap-month boundaries and excludes future dates from past ranges', () => {
  assert.deepEqual(recordDateOptions.map(o => o.label), ['All dates','Past 1 month','Past 3 months','Past 6 months','Past 9 months','Past 12 months']);
  for (const {value} of recordDateOptions) assert.equal(validDateFilter(value), value);
  assert.equal(validDateFilter('past-2'), '');
  const date = '2028-03-31';
  const lessons = ['2028-02-28','2028-02-29',date,'2028-04-01'].map(d => make(d, {date:d}));
  const at = new Date('2028-04-01T03:00Z'); // March 31 in Chicago
  assert.deepEqual(filterRecords(lessons,'past-1','',at).map(l => l.date), [date,'2028-02-29']);
  assert.deepEqual(filterRecords(lessons,'past-3','',at).map(l => l.date), [date,'2028-02-29','2028-02-28']);
});

test('local forms preserve calendar month and Records status through nested internal returns', () => {
  const back='/records?date=2026-11-20&status=scheduled&from=%2Fcalendar%3Fmonth%3D2026-11';
  const detail=withReturn('/lessons/morning',back);
  const form=new URL(withReturn('/lessons/morning/reschedule',detail),'https://test.local');
  const detailReturn=safeReturn(form.searchParams.get('from'),'/records');
  assert.equal(new URL(detailReturn,'https://test.local').searchParams.get('from'),back);
});

test('a stale reschedule cannot resurrect a cancellation or overwrite another revision', () => {
  const a=make('scheduled');
  const at=new Date('2026-11-18T18:00Z'), edit={date:'2026-12-04',time:'11:00',coach:'Ayu',location:'Court 1'};
  assert.throws(()=>applyReschedule({...a,status:'cancelled'},a.updatedAt,edit,at),/no longer scheduled/);
  assert.throws(()=>applyReschedule({...a,updatedAt:2},a.updatedAt,edit,at),/changed/);
  assert.throws(()=>applyReschedule(a,a.updatedAt,edit,new Date('2026-11-21T00:00Z')),/no longer scheduled/);
  assert.throws(()=>applyReschedule(a,a.updatedAt,{...edit,date:'2026-11-17'},at),/future date and time/);
  assert.throws(()=>applyReschedule(a,a.updatedAt,{...edit,date:'2026-11-18',time:'12:00'},at),/future date and time/);
  const updated=applyReschedule(a,a.updatedAt,edit,at);
  assert.equal(updated.id,a.id); assert.equal(updated.date,edit.date); assert.ok(updated.updatedAt>a.updatedAt);
});
