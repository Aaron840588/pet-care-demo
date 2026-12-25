import test from 'node:test';
import assert from 'node:assert/strict';
import { dayStory, storyStats } from './dayStory.js';
import { dayQueue } from './dailyCare.js';
import { visitBounds } from './dailyReview.js';
import { prepAlerts } from './assistant.js';
import { careFlags, planWeek, prepRevision } from './planner.js';
import { moveArea, routeLink, routeRows } from './routeOrder.js';
import { paymentMessage, visitMessage } from './visitPlanning.js';
import { extractPhone, petMeds } from './phone.js';
import { dailyVisits, visitKey } from './visitProgress.js';

const today = '2026-12-22';

test('dayStory preserves first row count while blocking storyStats export when a day has conflictingCount', () => {
  const conflicting = {
    id: 'b-conflict',
    clientId: 'c1',
    status: 'active',
    daySchedule: [
      { date: today, service: 'Twice daily|350' },
      { date: today, service: 'Basic Visit|200' },
    ],
    visitChecks: { [visitKey(today, 1)]: true, [visitKey(today, 2)]: true },
  };
  const summary = dayStory([conflicting], [{ id: 'c1', name: 'Ana' }], today, today);
  assert.equal(summary.visits, 2);
  assert.equal(summary.checked, 2);
  assert.equal(summary.unknown, 1);
  assert.equal(storyStats(summary, today, false), null);
  assert.equal(storyStats(summary, today, true), null);
});

test('dayQueue never guesses Visit 1 for legacy whole-day timeText on multi-visit bookings and preserves uncertain custom multi-time bookings', () => {
  const legacyMulti = {
    id: 'legacy-2x',
    clientName: 'Mia',
    date: today,
    service: 'Twice a day',
    timeText: '8 AM & 5 PM',
    status: 'active',
  };
  const customMulti = {
    id: 'custom-timed',
    clientName: 'Kai',
    daySchedule: [{ date: today, service: 'Custom', visitTimes: ['17:00', '09:00'] }],
    status: 'active',
  };
  const explicit = {
    id: 'explicit-2x',
    clientName: 'Leo',
    daySchedule: [{ date: today, service: 'Twice a day', visitTimes: ['07:30', '18:00'] }],
    status: 'active',
  };
  const rows = dailyVisits([legacyMulti, customMulti, explicit], [], today);
  const queued = dayQueue(rows, today);

  const legacyEntries = queued.filter(e => e.row.booking.id === 'legacy-2x');
  assert.equal(legacyEntries.length, 2);
  assert.deepEqual(legacyEntries.map(e => e.label), ['', '']);

  const customEntry = queued.find(e => e.row.booking.id === 'custom-timed');
  assert.equal(customEntry.label, '5:00 PM / 9:00 AM');
  assert.equal(queued.indexOf(customEntry) < queued.findIndex(e => e.row.booking.id === 'legacy-2x'), true);

  const explicitEntries = queued.filter(e => e.row.booking.id === 'explicit-2x');
  assert.deepEqual(explicitEntries.map(e => [e.index, e.label]), [[1, '7:30 AM'], [2, '6:00 PM']]);
});

test('visitBounds falls back to start when endDate is invalid, matching visitDay', () => {
  assert.deepEqual(visitBounds({ startDate: '2026-12-20', endDate: 'bad-date' }, today), {
    last: '2026-12-20',
    next: '',
  });
  assert.deepEqual(visitBounds({ startDate: '2026-12-25', endDate: '2026-02-30' }, today), {
    last: '2026-12-25',
    next: '2026-12-25',
  });
});

test('prepAlerts skips Review key return when client has a continuing booking next day', () => {
  const row = {
    client: { id: 'c1', address: '123 St', contact: '09171234567', keyStatus: 'received' },
    day: 2,
    of: 2,
  };
  assert.deepEqual(prepAlerts(row, null), ['Return key']);
  assert.deepEqual(prepAlerts(row, null, new Set(['c1'])), []);
  assert.deepEqual(prepAlerts(row, null, new Set(['other'])), ['Return key']);
});

test('prepRevision tracks specialNeedsNote and contact, careFlags handles legacy string meds and specialNeedsNote, and planWeek falls back to finalTotal', () => {
  const client = {
    id: 'c1',
    name: 'Sam',
    contact: '0917 000 1111',
    pets: [{ name: 'Milo', medications: ['Insulin'] }],
  };
  const booking = {
    id: 'b1',
    clientId: 'c1',
    status: 'active',
    daySchedule: [{ date: today, service: 'Basic Visit', specialNeedsNote: 'Keep calm' }],
    finalTotal: 450,
  };
  const { days } = planWeek([booking], [client], today, 0);
  const row = days[0].rows[0];
  assert.equal(days[0].estimate, 45000);
  assert.deepEqual(careFlags(row, today), ['Medication', 'Special care']);

  const base = prepRevision(row, today);
  const withNoteChange = {
    ...row,
    booking: {
      ...booking,
      daySchedule: [{ date: today, service: 'Basic Visit', specialNeedsNote: 'Extra water' }],
    },
  };
  const withContactChange = { ...row, client: { ...client, contact: '0918 222 3333' } };
  assert.notEqual(prepRevision(withNoteChange, today), base);
  assert.notEqual(prepRevision(withContactChange, today), base);
});

test('routeLink deduplicates unlinked missing addresses by booking id and moveArea keeps todayKeys within MAX_AREAS', () => {
  const unlinked = [
    { name: 'Sam', booking: { id: 'b1', clientId: '' }, client: { name: 'Sam', area: 'Lakeview', address: '' }, checks: [{ checked: false }], uncertain: false },
    { name: 'Sam', booking: { id: 'b2', clientId: '' }, client: { name: 'Sam', area: 'Lakeview', address: '' }, checks: [{ checked: false }], uncertain: false },
    { name: 'Jo', booking: { id: 'b3', clientId: 'c-jo' }, client: { name: 'Jo', area: 'Lakeview', address: '' }, checks: [{ checked: false }], uncertain: false },
    { name: 'Jo', booking: { id: 'b4', clientId: 'c-jo' }, client: { name: 'Jo', area: 'Lakeview', address: '' }, checks: [{ checked: false }], uncertain: false },
  ];
  const link = routeLink(routeRows(unlinked, []));
  assert.equal(link.missing, 3);

  const oldAreas = Array.from({ length: 200 }, (_, i) => `old-${i}`);
  const todayKeys = ['today-a', 'today-b'];
  const moved = moveArea(oldAreas, todayKeys, 'today-b', -1);
  assert.equal(moved.length, 200);
  assert.ok(moved.includes('today-a'));
  assert.ok(moved.includes('today-b'));
  assert.ok(moved.indexOf('today-b') < moved.indexOf('today-a'));
});

test('paymentMessage keeps two decimal places for centavos and visitMessage uses singular for 1 visit', () => {
  assert.match(paymentMessage({ toName: 'Jo', total: '1200.5', paid: 0 }), /₱1,200\.50/);
  assert.match(paymentMessage({ toName: 'Jo', total: '1200', paid: 0 }), /₱1,200\b/);
  assert.match(visitMessage('Jo', ['Milo'], [{ checked: true }]), /1 of 1 visit today\./);
  assert.match(visitMessage('Jo', ['Milo'], [{ checked: true }, { checked: false }]), /1 of 2 visits today\./);
});

test('extractPhone and petMeds handle free-text contacts and legacy string medications', () => {
  assert.equal(extractPhone('Viber: +63 917-123-4567 / backup 0918 000 0000'), '+639171234567');
  assert.equal(extractPhone('no number here'), '');
  assert.deepEqual(petMeds({ medications: ['  Insulin ', '', { name: '  Ear drops ', dose: '2 drops' }, { name: '   ' }] }), [
    { name: 'Insulin', dose: '', frequency: '', instructions: '' },
    { name: 'Ear drops', dose: '2 drops', frequency: '', instructions: '' },
  ]);
  assert.deepEqual(petMeds(null), []);
});
