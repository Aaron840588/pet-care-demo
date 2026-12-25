import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySchedule } from './monthlySchedule.js';

const once = 'Basic Visit|200';
const twice = 'Twice-a-day Visit|350';
const booking = { id: 'a', clientId: 'c', clientName: 'Alex', service: twice, timeText: '1 PM',
  startDate: '2026-12-18', endDate: '2026-12-22', status: 'pending' };
const schedule = rows => monthlySchedule(rows, [], 2026, 11);
const day = (d, service = once) => ({ date: '2026-12-' + d, service, time: '7 AM' });

test('groups separate bookings by client, orders dates and never outputs times or notes', () => {
  const later = { ...booking, id: 'b', daySchedule: [day(26), day(24, twice), day(25, twice)], notes: 'Call at 11:30' };
  const groups = monthlySchedule([later, booking], [{ id: 'c', name: 'Alex L' }], 2026, 11);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, 'Alex L');
  assert.deepEqual(groups[0].lines.map(l => [l.range, l.visits]), [['18–22', 2], ['24–25', 2], ['26', 1]]);
  assert.doesNotMatch(JSON.stringify(groups), /1 PM|7 AM|11:30|Call/);
  assert.equal(later.daySchedule[0].date, '2026-12-26');
});

test('respects explicit skipped dates, tentative status and separate clients sharing a name', () => {
  const rows = schedule([booking, { ...booking, id: 'b', clientId: 'b', status: 'tentative',
    daySchedule: [day(20), day(22), day(24), day(26)] }]);
  assert.equal(rows.length, 2);
  const line = rows[1].lines[0];
  assert.equal(line.range, '20, 22, 24, 26');
  assert.ok(line.everyOther);
  assert.equal(line.status, 'tentative');
});

test('continuous cross-year stays appear in both months, gaps stay empty', () => {
  const b = { ...booking, startDate: '2026-12-30', endDate: '2027-01-02' };
  assert.equal(schedule([b])[0].lines[0].range, 'Dec 30 – Jan 2');
  assert.equal(monthlySchedule([b], [], 2027, 0)[0].lines[0].range, 'Dec 30 – Jan 2');
  assert.deepEqual(monthlySchedule([b], [], 2027, 1), []);
  assert.deepEqual(schedule([{ ...b, daySchedule: [{ date: '2027-01-02' }] }]), []);
});

test('cancelled visits stay out of the monthly list just as in Today and Workload', () => {
  for (const status of ['cancelled', 'canceled']) {
    assert.deepEqual(schedule([{ ...booking, status }]), []);
  }
});

test('legacy single dates, custom services and extra visit charges', () => {
  const legacy = { id: 's', date: '2026-12-19', service: 'Custom|200' };
  assert.equal(schedule([legacy])[0].lines[0].visits, 0);
  const extra = { ...day(20), extraVisit: 150 };
  assert.equal(schedule([{ ...booking, daySchedule: [extra] }])[0].lines[0].visits, 2);
});
