import test from 'node:test';
import assert from 'node:assert/strict';

import {
  filterKeyClientsByStatus,
  getKeyStatusCounts,
  getOrderedKeyClients,
} from './keyTrackerLogic.js';

const clients = [
  { id: 'none-1', name: 'No Key' },
  { id: 'returned-1', name: 'Returned One', keyStatus: 'returned' },
  { id: 'pending-1', name: 'Pending One', keyStatus: 'pending' },
  { id: 'received-1', name: 'Received One', keyStatus: 'received' },
  { id: 'pending-2', name: 'Pending Two', keyStatus: 'pending' },
];

test('getKeyStatusCounts counts active key statuses only', () => {
  assert.deepEqual(getKeyStatusCounts(clients), {
    pending: 2,
    received: 1,
    returned: 1,
  });
});

test('filterKeyClientsByStatus filters active clients by the selected status', () => {
  assert.deepEqual(
    filterKeyClientsByStatus(clients, 'pending').map((client) => client.id),
    ['pending-1', 'pending-2'],
  );
});

test('getOrderedKeyClients keeps pending, received, returned grouping when no filter is selected', () => {
  assert.deepEqual(
    getOrderedKeyClients(clients).map((client) => client.id),
    ['pending-1', 'pending-2', 'received-1', 'returned-1'],
  );
});

import { keyChangeNeedsConfirm, nextKeyDate, fmtKeyDate } from './keyTrackerLogic.js';

test('keyChangeNeedsConfirm guards removing a key and moving a held key back to pending', () => {
  assert.equal(keyChangeNeedsConfirm('received', 'none'), true);
  assert.equal(keyChangeNeedsConfirm('pending', 'none'), true);
  assert.equal(keyChangeNeedsConfirm('returned', 'none'), true);
  assert.equal(keyChangeNeedsConfirm('received', 'pending'), true);
  assert.equal(keyChangeNeedsConfirm(undefined, 'none'), false);
  assert.equal(keyChangeNeedsConfirm('none', 'pending'), false);
  assert.equal(keyChangeNeedsConfirm('pending', 'received'), false);
  assert.equal(keyChangeNeedsConfirm('received', 'returned'), false);
  assert.equal(keyChangeNeedsConfirm('returned', 'pending'), false);
});

test('nextKeyDate keeps the received date unless a new key is received', () => {
  const held = { keyStatus: 'received', keyDate: '2026-12-10' };
  assert.equal(nextKeyDate(held, 'pending', '2026-12-18'), '2026-12-10');
  assert.equal(nextKeyDate(held, 'none', '2026-12-18'), '2026-12-10');
  assert.equal(nextKeyDate(held, 'returned', '2026-12-18'), '2026-12-10');
  assert.equal(nextKeyDate({ keyStatus: 'pending' }, 'received', '2026-12-18'), '2026-12-18');
  assert.equal(nextKeyDate({ keyStatus: 'returned', keyDate: '2026-11-01' }, 'received', '2026-12-18'), '2026-12-18');
  assert.equal(nextKeyDate({ keyStatus: 'pending' }, 'none', '2026-12-18'), null);
});

test('fmtKeyDate shows dates only, never a time', () => {
  assert.equal(fmtKeyDate('2026-12-18'), 'Dec 18, 2026');
  assert.equal(fmtKeyDate('2026-1-5'), 'Jan 5, 2026');
  const iso = '2026-12-18T03:15:00.000Z';
  assert.equal(fmtKeyDate(iso), new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }));
  assert.equal(fmtKeyDate({ seconds: Date.UTC(2026, 11, 18, 4) / 1000 }), fmtKeyDate(new Date(Date.UTC(2026, 11, 18, 4)).toISOString()));
  for (const value of ['2026-12-18', iso]) assert.doesNotMatch(fmtKeyDate(value), /\d:\d|AM|PM/);
  assert.equal(fmtKeyDate(''), null);
  assert.equal(fmtKeyDate('not a date'), null);
});
