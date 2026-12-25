import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveReads, dashboardReady, feedsCurrent } from './liveReads.js';
import { COLLECTION_KEYS, readCloud, readRestoreTargets, snapshotRows, makeBackup, parseBackup } from './backup.js';
import { summarizeInvoices } from './earnings.js';

function snapshot(records = [], metadata = {}, changes = records) {
  return { docs: records.map(row => ({ id: row.id, data: () => row })), metadata, docChanges: () => changes };
}

function setup() {
  const events = [];
  const listeners = {};
  const rows = {};
  let status;
  const reads = createLiveReads((key, next, error) => {
    events.push('start ' + key);
    listeners[key] = { next, error };
    return () => events.push('stop ' + key);
  }, (key, snap) => { rows[key] = snapshotRows(snap); }, state => { status = state; });
  return { reads, events, listeners, rows, status: () => status };
}

test('reconnect retries only failed listeners and ignores stale events without losing history', () => {
  const { reads, events, listeners, rows, status } = setup();
  const first = listeners.invoices;
  first.next(snapshot([{ id: 'old', total: 100 }]));
  first.error();
  listeners.bookings.error();
  listeners.clients.next(snapshot([], { fromCache: true }));
  reads.retry();
  reads.retry();
  first.next(snapshot());
  assert.equal(rows.invoices[0].id, 'old');
  assert.deepEqual(events.slice(5), ['stop bookings', 'start bookings', 'stop invoices', 'start invoices']);
  listeners.invoices.next(snapshot([{ id: 'old', total: 100 }, { id: 'new', total: 29 }]));
  assert.equal(status().invoices, 'live');
  assert.equal(summarizeInvoices(rows.invoices).total, 129);
  reads.close();
});

test('dashboard keeps full invoice history and reuses it for records and earnings', () => {
  const { reads, events, listeners, status, rows } = setup();
  assert.deepEqual(Object.keys(listeners), ['clients', 'bookings', 'invoices', 'reminders', 'pendingErrands']);
  listeners.invoices.next(snapshot([{ id: 'old', total: 1 }], { fromCache: true }));
  assert.equal(status().invoices, 'cached');
  assert.equal(dashboardReady(status()), false);
  const invoices = Array.from({ length: 605 }, (_, i) => ({ id: String(i), total: 100 }));
  for (const key of Object.keys(listeners)) listeners[key].next(snapshot(key === 'invoices' ? invoices : []));
  assert.equal(dashboardReady(status()), true);
  assert.equal(status().invoices, 'live');
  for (const tab of ['earnings', 'settings', 'dashboard', 'earnings']) reads.open(tab);
  assert.equal(events.length, 5);
  assert.equal(summarizeInvoices(rows.invoices).total, 60500);
  // Opening Invoice Records reuses the full invoices listener and only upgrades errands.
  reads.open('records');
  assert.deepEqual(events.slice(5), ['start errands']);
  assert.equal(events.filter(e => e === 'start invoices').length, 1);
  listeners.invoices.next(snapshot([], { hasPendingWrites: true }));
  assert.equal(status().invoices, 'saving');
  listeners.invoices.next(snapshot([], {}, [{ type: 'removed' }]));
  assert.deepEqual(rows.invoices, []);
  reads.close();
  assert.equal(events.length, 12);
});

test('errands upgrade once, ignore late pending events and keep all rows for invoicing', () => {
  const { reads, events, listeners, rows } = setup();
  const pending = { id: 'p', status: 'pending' };
  const full = [pending, { id: 'old' }, { id: 'd', status: 'done' }];
  listeners.pendingErrands.next(snapshot([pending]));
  reads.open('invoices');
  reads.open('errands');
  assert.deepEqual(rows.errands, [pending]);
  listeners.errands.next(snapshot(full));
  listeners.pendingErrands.next(snapshot([pending]));
  assert.deepEqual(rows.errands, full);
  reads.open('dashboard');
  reads.open('invoices');
  assert.deepEqual(events.slice(5), ['start errands', 'stop pendingErrands']);
  reads.close();
  listeners.errands.next(snapshot([pending]));
  assert.deepEqual(rows.errands, full);
  assert.equal(events.filter(e => e === 'stop pendingErrands').length, 1);
});

test('opening Invoice Records loads full errands so deleting an invoice can un-bill completed errands', () => {
  const { reads, events, listeners, rows } = setup();
  const pending = { id: 'p', status: 'pending' };
  const completedBilled = { id: 'd', status: 'done', isBilled: true };
  listeners.pendingErrands.next(snapshot([pending]));
  reads.open('records');
  assert.deepEqual(events.slice(5), ['start errands']);
  listeners.errands.next(snapshot([pending, completedBilled]));
  assert.deepEqual(events.slice(5), ['start errands', 'stop pendingErrands']);
  assert.deepEqual(rows.errands, [pending, completedBilled]);
  reads.open('records');
  assert.equal(events.filter(e => e === 'start errands').length, 1);
  reads.close();
});

test('own pets open on demand and failed listeners retry independently', () => {
  const { reads, listeners, status, events } = setup();
  reads.open('own-pets');
  listeners.ownPets.next(snapshot());
  listeners.donations.error();
  assert.equal(status().donations, 'error');
  reads.open('own-pets');
  assert.equal(status().donations, 'pending');
  listeners.donations.next(snapshot());
  reads.open('own-pets');
  assert.equal(status().donations, 'live');
  assert.deepEqual(events.slice(5), ['start ownPets', 'start donations', 'stop donations', 'start donations']);
  reads.close();
});

test('backup reads every collection before deferred views open, preview skips empty lists', async () => {
  const { reads, events } = setup();
  reads.open('settings');
  const calls = [];
  const fetch = async key => {
    calls.push(key);
    if (key === 'ownPets') return snapshot([{ id: 'p', name: 'Spot' }]);
    if (key === 'donations') return snapshot([{ id: 'd', amount: 500 }]);
    if (key === 'errands') return snapshot([{ id: 'e', status: 'done', title: 'Food' }]);
    return snapshot();
  };
  const data = parseBackup(makeBackup(await readCloud(null, fetch), []));
  assert.deepEqual(calls, COLLECTION_KEYS);
  assert.equal(data.errands[0].status, 'done');
  assert.equal(data.donations[0].amount, 500);
  assert.equal(data.ownPets[0].name, 'Spot');
  calls.length = 0;
  const targets = await readRestoreTargets(null, data, fetch);
  assert.deepEqual(calls, ['errands', 'ownPets', 'donations']);
  assert.deepEqual(targets.invoices, []);
  assert.equal(events.length, 5);
  reads.close();
});

test('a ticked visit that is still uploading keeps the visit list current', () => {
  const { reads, listeners, status } = setup();
  for (const key of Object.keys(listeners)) listeners[key].next(snapshot());
  assert.equal(feedsCurrent(status(), ['bookings', 'clients']), true);
  listeners.bookings.next(snapshot([{ id: 'A', visitChecks: { x: true } }], { hasPendingWrites: true }));
  assert.equal(status().bookings, 'saving');
  assert.equal(feedsCurrent(status(), ['bookings', 'clients']), true);
  listeners.bookings.next(snapshot([{ id: 'A' }], {}, []));
  assert.equal(status().bookings, 'live');
  assert.equal(feedsCurrent(status(), ['bookings']), true);
  reads.close();
});

test('cached, stale, failed or unopened feeds are never current, even with uploads pending', () => {
  assert.equal(feedsCurrent({ bookings: 'cached', clients: 'live' }, ['bookings', 'clients']), false);
  assert.equal(feedsCurrent({ bookings: 'stale', clients: 'live' }, ['bookings']), false);
  assert.equal(feedsCurrent({ bookings: 'error' }, ['bookings']), false);
  assert.equal(feedsCurrent({ bookings: 'pending' }, ['bookings']), false);
  assert.equal(feedsCurrent({ bookings: 'retrying' }, ['bookings']), false);
  assert.equal(feedsCurrent({}, ['bookings']), false);
  // Disconnected: other listeners fall back to cache while the tick is queued.
  assert.equal(feedsCurrent({ bookings: 'saving', clients: 'saving', invoices: 'cached' }, ['bookings', 'clients']), false);
  // A tab that is still opening does not hide today's visits.
  assert.equal(feedsCurrent({ bookings: 'saving', clients: 'live', errands: 'pending' }, ['bookings', 'clients']), true);
});
