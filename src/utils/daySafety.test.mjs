import test from 'node:test';
import assert from 'node:assert/strict';
import { hasBookingHistory, sameRequest, bookingPatch, changeReminder, messageKey, reviewDay, tickTimes, visitsFirst } from './daySafety.js';
import { reportSlots } from './reportQueue.js';
import { visitKey } from './visitDays.js';

const date = '2026-12-21';
const booking = { id: 'booking', clientId: 'a', clientName: 'Alex', date, service: 'Twice daily' };

test('linked bookings cannot transfer to a namesake or clear their client', () => {
  for (const clientId of ['b', '']) {
    assert.throws(() => bookingPatch(booking, { clientId, clientName: 'Alex' }));
  }
  assert.deepEqual(bookingPatch(booking, { clientId: 'a', clientName: 'Alex', notes: 'ok', id: 'x' }), { notes: 'ok' });
  assert.deepEqual(bookingPatch({}, { clientId: 'a' }), { clientId: 'a' });
  assert.deepEqual(bookingPatch(booking, { status: 'done' }), { status: 'done' });
});

test('late acknowledgement, failed write and new text stay separate', () => {
  const first = { text: 'feed', pending: {} };
  const submitted = changeReminder(first, { type: 'submit', id: 'x', text: 'feed' });
  const second = changeReminder(submitted, { type: 'edit', previous: '', text: 'keys' });
  assert.deepEqual(changeReminder(second, { type: 'recover', id: 'x' }), second);
  assert.deepEqual(changeReminder(second, { type: 'confirmed', ids: ['x'] }), { text: 'keys', pending: {} });
  assert.deepEqual(changeReminder(submitted, { type: 'recover', id: 'x' }), first);
  assert.throws(() => changeReminder(second, { type: 'submit', id: 'y', text: 'feed' }));
  assert.throws(() => changeReminder(second, { type: 'edit', previous: 'old tab', text: 'old' }));
});

test('messages stay scoped to owner, booking, client, date and payment revision', () => {
  const draft = { booking, date };
  const key = messageKey('a', draft);
  assert.notEqual(key, messageKey('b', draft));
  for (const patch of [{ date: '2026-12-22' }, { booking: { ...booking, id: 'next' } },
    { booking: { ...booking, clientId: 'b' } }, { index: 2 }]) {
    assert.notEqual(key, messageKey('a', { ...draft, ...patch }));
  }
  const invoice = { id: 'i', toName: 'Alex', paid: 0, total: 500 };
  for (const patch of [{ paid: 1 }, { paymentRevision: 'new' }, { total: 100 }, { toName: 'Lee' }]) {
    assert.notEqual(messageKey('a', { invoice }), messageKey('a', { invoice: { ...invoice, ...patch } }));
  }
});

test('wrap up keeps split visits in their original slots and never infers a check', () => {
  const b = { ...booking, visitTimes: ['', '08:00'], visitChecks: { [visitKey(date, 1)]: true } };
  const slots = reportSlots('owner', b, date);
  const storage = { getItem: key => key === slots[1].key ? '1' : null };
  const rows = reviewDay('owner', [b], date, storage);
  assert.deepEqual(rows.map(s => [s.index, s.visit, s.report, s.time]),
    [[1, false, true, ''], [2, true, false, '8:00 AM']]);
  assert.equal(reviewDay('owner', [{ ...b, status: 'done' }], date, storage).length, 1);
  assert.deepEqual(tickTimes(b, date, slots.map(s => s.time)), ['', '8:00 AM']);
  assert.deepEqual(tickTimes(booking, date, ['morning']), []);
  assert.deepEqual(reportSlots('owner', { ...booking, timeText: 'morning' }, date).map(s => s.time), ['', '']);
  assert.equal(reportSlots('owner', booking, date).length, 2);
});

test('wrap up starts with the visits not ticked, earliest first, then the reports', () => {
  const at = (id, times, ticked = []) => ({ id, clientName: id, dateOnly: true, startDate: date, endDate: date,
    daySchedule: [{ date, service: times.length > 1 ? 'Twice-a-day Visit|350' : 'Basic Visit|200', visitTimes: times }],
    visitChecks: Object.fromEntries(ticked.map(i => [visitKey(date, i), true])) });
  const rows = reviewDay('owner', [at('Ana', ['11:00', '19:30'], [1]), at('Ben', ['']), at('Cy', ['06:00', '18:00'], [1]), at('Dee', ['12:30'])],
    date, { getItem: () => null });
  assert.deepEqual(visitsFirst(rows).map(row => row.booking.id + row.index), ['Dee1', 'Cy2', 'Ana2', 'Ben1', 'Cy1', 'Ana1']);
});

test('unassigned requests retain history and reject stale links', () => {
  const request = { ...booking, clientId: '', status: 'tentative' };
  assert.ok(sameRequest(request, { ...request }));
  for (const change of [{ status: 'cancelled' }, { notes: 'changed' }, { clientId: 'a' },
    { visitChecks: { a: true } }, { clientName: 'someone else' }, { daySchedule: [] }]) {
    assert.equal(sameRequest(request, { ...request, ...change }), false);
  }
  const key = reportSlots('owner', request, date)[0].key;
  const storage = { length: 1, key: () => key };
  assert.equal(hasBookingHistory(request, [], 'owner', storage), true);
  assert.equal(hasBookingHistory(request, [], 'demo', storage), false);
  assert.equal(hasBookingHistory(request, [{ bookingId: booking.id }], 'demo', storage), true);
  assert.equal(hasBookingHistory({ ...request, visitChecks: { a: true } }, [], 'demo', storage), true);
});
