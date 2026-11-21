const test = require('node:test');
const assert = require('node:assert/strict');
const { effectiveLessonStatus, lessonStartMs, nextScheduledLesson, toLocalDate } = require('../src/lib/clock');
const { calendarDateDestination, filterRecords, recordDateOptions, validDateFilter } = require('../src/lib/lesson-calendar');
const { applyReschedule } = require('../src/lib/lesson-updates');
const { safeReturn, withReturn } = require('../src/lib/navigation');

const make = (id, changes = {}) => ({id, date: '2026-11-20', time:'10:00', timezone:'America/Chicago',
  coach:'Coach Morgan', location:'North Court 2', status:'scheduled', createdAt:1, updatedAt:1, ...changes});
const note = lessonId => ({id:'note-' + lessonId, lessonId});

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

test('each date opens its one appointment, records, notes, or nothing', () => {
  const a=make('morning'), b=make('evening',{time:'18:00'}), c=make('cancelled',{status:'cancelled'});
  assert.equal(calendarDateDestination(a.date,[a],[]),'/lessons/morning');
  assert.equal(calendarDateDestination(a.date,[b,a],[]),'/records?date=2026-11-20');
  assert.equal(calendarDateDestination(a.date,[a],[note('morning')]),'/records?date=2026-11-20');
  assert.equal(calendarDateDestination(c.date,[c],[note('cancelled')]),'/notes?date=2026-11-20');
  assert.equal(calendarDateDestination(c.date,[c],[]),'/lessons/cancelled');
  assert.equal(calendarDateDestination('2026-11-21',[a],[note('morning')]),null);
});

test('Records intersects exact date/month with effective status and scales outside fixture months', () => {
  const a=make('morning'),b=make('evening',{time:'18:00'}),future=make('later',{date:'2027-02-05'});
  const at=new Date('2026-11-20T17:00Z'), all=[a,b,future];
  assert.deepEqual(filterRecords(all,a.date,'scheduled',at).map(l=>l.id),['evening']);
  assert.deepEqual(filterRecords(all,'2026-11','completed',at).map(l=>l.id),['morning']);
  assert.deepEqual(filterRecords(all,'','',at).map(l=>l.id),['later','evening','morning']);
  assert.equal(validDateFilter('2026-02-31'),'');
});

test('Records date choices come from stored lessons and keep valid date filters from links', () => {
  const lessons = [
    make('morning', {date: '2028-12-31'}),
    make('evening', {date: '2028-12-31', time: '18:00'}),
    make('next-year', {date: '2029-01-02'}),
  ];
  const options = recordDateOptions(lessons, '');
  assert.deepEqual(options.map(option => option.value), ['2028-12', '2028-12-31', '2029-01', '2029-01-02']);
  assert.equal(options[0].label, 'December 2028');
  assert.deepEqual(recordDateOptions([], ''), []);
  assert.deepEqual(recordDateOptions([], '2029-02').map(option => option.value), ['2029-02']);
  assert.deepEqual(recordDateOptions([], '2029-02-01').map(option => option.value), ['2029-02-01']);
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
  const updated=applyReschedule(a,a.updatedAt,edit,at);
  assert.equal(updated.id,a.id); assert.equal(updated.date,edit.date); assert.ok(updated.updatedAt>a.updatedAt);
});
