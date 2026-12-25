import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyVisits, visitKey, paymentMatches, duplicateInvoice } from './visitProgress.js';
import { makeBackup, parseBackup, COLLECTION_KEYS } from './backup.js';
import { createLiveReads } from './liveReads.js';

const date = '2026-12-16';
const later = '2026-12-18';
const booking = {
  id: 'b', clientId: 'c', startDate: date, endDate: later, status: 'active',
  daySchedule: [{ date, service: 'Twice-a-day Visit|350' }, { date: later, service: 'Basic Visit|200' }],
};

test('a check affects only one visit on one date and survives a backup round trip', () => {
  const check = visitKey(date, 1);
  const marked = { ...booking, visitChecks: { [check]: true } };
  const data = Object.fromEntries(COLLECTION_KEYS.map(k => [k, k === 'bookings' ? [marked] : []]));
  const { bookings } = parseBackup(makeBackup(data, []));
  assert.deepEqual(dailyVisits(bookings, [], date)[0].checks.map(x => x.checked), [true, false]);
  assert.deepEqual(dailyVisits(bookings, [], '2026-12-17'), []);
  assert.deepEqual(dailyVisits(bookings, [], later)[0].checks.map(x => x.checked), [false]);
  assert.equal(bookings[0].status, 'active');
  assert.deepEqual(bookings[0].daySchedule, booking.daySchedule);
  assert.ok(!check.includes('.'));
});

test('legacy ranges, extra visits and unconfirmed bookings', () => {
  const legacy = { ...booking, daySchedule: [], service: 'Play & Visit|250', extraVisit: 150 };
  assert.equal(dailyVisits([legacy], [], '2026-12-17')[0].checks.length, 2);
  for (const status of ['tentative', 'done', 'cancelled']) {
    assert.deepEqual(dailyVisits([{ ...legacy, status }], [], date), []);
  }
  const custom = dailyVisits([{ id: 'c', date, service: 'Custom' }], [], date)[0];
  assert.equal(custom.uncertain, true);
  assert.equal(custom.checks.length, 0);
  const counted = { ...custom.booking, visitChecks: { [custom.countKey]: 3 } };
  assert.equal(dailyVisits([counted], [], date)[0].checks.length, 3);
});

test('payment undo rejects subsequent edits, deletes and changed revisions', () => {
  const expected = { total: 400, paid: 350, tip: 5, paymentRevision: 'first' };
  assert.equal(paymentMatches({ ...expected, notes: 'Other update' }, expected), true);
  for (const change of [{ total: 501 }, { paid: 400 }, { tip: 10 }, { paymentRevision: 'second' }]) {
    assert.equal(paymentMatches({ ...expected, ...change }, expected), false);
  }
  assert.equal(paymentMatches(undefined, expected), false);
});

test('duplicate detection matches the original booking or draft without matching empty IDs', () => {
  const invoice = { bookingId: 'a', sourceDraftId: 'b' };
  assert.equal(duplicateInvoice([invoice], 'a', 'c'), invoice);
  assert.equal(duplicateInvoice([invoice], 'other', 'b'), invoice);
  assert.equal(duplicateInvoice([invoice, {}], '', ''), undefined);
});

test('pending local changes remain visible until the server acknowledges them', () => {
  const events = {};
  let state;
  const reads = createLiveReads((key, next) => { events[key] = next; }, () => {}, s => { state = s; });
  const sync = metadata => events.bookings({ metadata, docChanges: () => [] });
  sync({ fromCache: true, hasPendingWrites: true });
  assert.equal(state.bookings, 'saving');
  sync({ fromCache: true });
  assert.equal(state.bookings, 'cached');
  sync({});
  assert.equal(state.bookings, 'live');
  reads.close();
});

test('a null entry in daySchedule does not break the daily visit list', () => {
  const rows = dailyVisits([
    { id: 'n1', clientId: 'x', status: 'active', daySchedule: [null, { date: '2026-12-21', service: 'Basic Visit|200' }] },
  ], [{ id: 'x', name: 'X' }], '2026-12-21');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].service, 'Basic Visit');
  assert.equal(rows[0].checks.length, 1);
});
