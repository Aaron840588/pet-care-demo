import test from 'node:test';
import assert from 'node:assert/strict';
import { petsAbove } from './calculations.js';
import { profileOf, profilePatch } from './clientNotes.js';
import { bookingsToFinish, finishSteps, keyGoesBack } from './finishBooking.js';
import { reviewItems } from './dailyReview.js';
import { reportBegun } from './phase16.js';
import { prepAlerts } from './assistant.js';

const today = '2026-12-24';
const booking = { id: 'b', clientId: 'c', startDate: today, endDate: today, status: 'active' };
const client = { id: 'c', name: 'Test', keyStatus: 'received' };
const data = who => ({ invoices: [{ id: 'i', bookingId: 'b' }], clients: [who], bookings: [booking], today });

test('a key they keep is never asked back, any other still is', () => {
  const regular = { ...client, keyStays: true };
  assert.equal(keyGoesBack(booking, client, [booking], today), true);
  assert.equal(keyGoesBack(booking, regular, [booking], today), false);
  assert.equal(finishSteps(booking, data(client)).keyHeld, true);
  assert.equal(finishSteps(booking, data(regular)).keyHeld, false);
  assert.equal(bookingsToFinish(data(client)).length, 1);
  assert.equal(bookingsToFinish(data(regular)).length, 0);
  assert.equal(reviewItems([booking], [], [client], today).keys.length, 1);
  assert.equal(reviewItems([booking], [], [regular], today).keys.length, 0);
  assert.ok(prepAlerts({ client, day: 1, of: 1 }).includes('Return key'));
  assert.ok(!prepAlerts({ client: regular, day: 1, of: 1 }).includes('Return key'));
});

test('keeping a key changes only that, also with a profile draft from before', () => {
  const original = profileOf(client);
  assert.deepEqual(profilePatch(original, { ...original, keyStays: true }, client), { keyStays: true });
  const { keyStays: _a, ...older } = original;
  assert.deepEqual(profilePatch(older, { ...older, notes: 'x' }, { ...client, keyStays: true }), { notes: 'x' });
});

test('pets above what the service covers', () => {
  const services = [{ name: 'Basic Visit', defaultSub: 'up to 2 pets' }, { name: 'Big', defaultSub: 'Up to 4 cats' }, { name: 'Plain', defaultSub: '' }];
  assert.equal(petsAbove('Basic Visit|200', 2, services), 0);
  assert.equal(petsAbove('Basic Visit|200', 4, services), 2);
  assert.equal(petsAbove('Big|400', 5, services), 1);
  assert.equal(petsAbove('Plain|1', 3, services), 1);
  assert.equal(petsAbove('', 0, services), 0);
});

test('only a report they began and did not send is left to do', () => {
  assert.equal(reportBegun({ label: 'Not ticked' }), false);
  assert.equal(reportBegun({ label: 'Check messages' }), false);
  assert.equal(reportBegun({ label: 'Draft', draftId: 'd' }), true);
  assert.equal(reportBegun({ label: 'Picture ready · tick after sending' }), true);
  assert.equal(reportBegun({ label: 'Sent', sent: true }), false);
  assert.equal(reportBegun(undefined), false);
});
