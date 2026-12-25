import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, repeatDates, reviewSchedule, workload } from './workload.js';
import { makeDay } from './scheduleLogic.js';
import { dailyVisits, visitKey } from './visitProgress.js';
import { monthlySchedule } from './monthlySchedule.js';
import { calcDayTotal } from './calculations.js';
import { COLLECTION_KEYS, makeBackup, parseBackup } from './backup.js';

const once = 'Basic Visit|200';
const twice = 'Twice-a-day Visit|350';
const today = '2026-12-16';
const other = '2026-12-18';
const booking = { id: 'b', clientId: 'c', status: 'active', startDate: today, endDate: other,
  daySchedule: [makeDay(today, twice), makeDay(other, once)] };

test('recurrence uses inclusive calendar dates across December and leap day', () => {
  assert.deepEqual(repeatDates('2026-12-30', '2027-01-04', 'alternate').dates,
    ['2026-12-30', '2027-01-01', '2027-01-03']);
  assert.deepEqual(repeatDates('2028-02-28', '2028-03-01', 'daily').dates,
    ['2028-02-28', '2028-02-29', '2028-03-01']);
  assert.deepEqual(repeatDates(today, '2026-12-31', 'weekly').dates,
    [today, '2026-12-23', '2026-12-30']);
});

test('weekdays, weekends and chosen weekdays exclude skipped days', () => {
  const end = '2026-12-21';
  assert.deepEqual(repeatDates(today, end, 'weekdays').dates, [today, '2026-12-17', other, end]);
  assert.deepEqual(repeatDates(today, end, 'weekends').dates, ['2026-12-19', '2026-12-20']);
  assert.deepEqual(repeatDates(today, end, 'custom', [0, 3, 5]).dates, [today, other, '2026-12-20']);
  assert.ok(repeatDates(today, end, 'custom').error);
});

test('invalid, empty and excessively long ranges cannot become partial bookings', () => {
  for (const [from, to] of [[other, today], ['', today], ['2026-02-30', today], [today, '2028-12-16']]) {
    const result = repeatDates(from, to, 'daily');
    assert.ok(result.error);
    assert.deepEqual(result.dates, []);
  }
  assert.equal(repeatDates('2026-01-01', '2026-12-31', 'weekly').dates.length, 53);
});

test('workload honors explicit gaps and counts visits, not bookings or pesos', () => {
  const dates = repeatDates(today, other, 'daily').dates;
  const checked = { ...booking, visitChecks: { [visitKey(today, 1)]: true } };
  const legacy = { id: 'a', service: once, startDate: today, endDate: other, extraVisit: 200 };
  const tentative = { id: 't', date: today, service: twice, status: 'tentative' };
  const rows = [checked, legacy, tentative, { ...booking, id: 'cancel', status: 'cancelled' }];
  const before = JSON.stringify(rows);
  const days = workload(rows, dates, today);
  assert.deepEqual([...days.values()].map(day => [day.confirmed, day.tentative]), [[4,2],[2,0],[3,0]]);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(dailyVisits(rows, [], today).flatMap(row => row.checks).length, days.get(today).confirmed);
});

test('historical done visits count, closed future bookings do not reserve space', () => {
  const days = workload([{ ...booking, status: 'done' }], [today, other], today);
  assert.equal(days.get(today).confirmed, 2);
  assert.equal(days.get(other).confirmed, 0);
});

test('unknown service counts and missing sync never give a false availability promise', () => {
  const custom = { id: 'x', date: today, service: 'Custom|500' };
  const load = workload([custom], [today], today).get(today);
  assert.equal(assess(load, 6, 1, '', true).fits, false);
  custom.visitChecks = { [visitKey(today, 'count')]: 3 };
  const resolved = workload([custom], [today], today).get(today);
  assert.equal(resolved.confirmed, 3);
  assert.equal(assess(resolved, 6, 1, '', false).fits, false);
  assert.equal(assess(resolved, 6, 0, '', true).fits, false);
  assert.equal(assess(resolved, 6, 3, '', true).fits, true);
});

test('warn on duplicate clients and tentative conflicts, exclude current booking on edit', () => {
  const pending = { id: 't', status: 'tentative', service: once, date: today };
  const records = [booking, pending];
  const [newRow] = reviewSchedule(records, [makeDay(today, twice)], today, null, 'c', 4, true);
  assert.deepEqual(newRow.reasons, ['Client already booked', 'Overlaps one to confirm']);
  const [edit] = reviewSchedule(records, [makeDay(today, twice)], today, 'b', 'c', 4, true);
  assert.equal(edit.fits, true);
  const [over] = reviewSchedule(records, [makeDay(today, twice)], today, null, 'other', 3, true);
  assert.deepEqual(over.reasons, ['Over daily limit']);
});

test('only checked dates feed pricing, monthly list, Today and backup restore', () => {
  const dates = repeatDates('2026-12-20', '2026-12-26', 'alternate').dates.filter(d => d !== '2026-12-24');
  const series = { ...booking, dateOnly: true, startDate: dates[0], endDate: dates.at(-1),
    daySchedule: dates.map(date => makeDay(date, twice)) };
  const data = Object.fromEntries(COLLECTION_KEYS.map(k => [k, k === 'bookings' ? [series] : []]));
  const { bookings } = parseBackup(makeBackup(data, []));
  assert.equal(bookings[0].daySchedule.reduce((sum, day) => sum + calcDayTotal(day), 0), 1050);
  assert.equal(monthlySchedule(bookings, [], 2026, 11)[0].lines[0].range, '20, 22, 26');
  assert.equal(dailyVisits(bookings, [], '2026-12-24').length, 0);
  assert.equal(dailyVisits(bookings, [], '2026-12-26')[0].checks.length, 2);
});
