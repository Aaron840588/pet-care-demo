import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingsToFinish, finishSteps, keyGoesBack, notInvoiced, thankYouMessage, typedInvoice } from './finishBooking.js';

const today = '2027-03-10';
const stay = (id, startDate, endDate, more = {}) => ({ id, clientId: 'c1', clientName: 'Ana', status: 'active', startDate, endDate, ...more });
const client = (more = {}) => ({ id: 'c1', name: 'Ana', keyStatus: 'received', ...more });
const ids = rows => rows.map(row => row.booking.id);

test('a stay is listed from its last day until nothing is left to do', () => {
  const data = (bookings, invoices = [], clients = [client({ keyStatus: 'none' })]) => ({ bookings, invoices, clients, today });
  assert.deepEqual(ids(bookingsToFinish(data([stay('a', '2027-03-08', '2027-03-11')]))), []);
  assert.deepEqual(ids(bookingsToFinish(data([stay('a', '2027-03-08', '2027-03-10')]))), ['a']);
  const done = stay('a', '2027-03-08', '2027-03-10', { status: 'done' });
  assert.deepEqual(ids(bookingsToFinish(data([done]))), ['a']);
  assert.deepEqual(ids(bookingsToFinish(data([done], [{ id: 'i', bookingId: 'a' }]))), []);
  assert.deepEqual(ids(bookingsToFinish(data([done], [{ id: 'i', bookingId: 'a' }], [client()]))), ['a']);
  for (const status of ['tentative', 'cancelled', 'canceled']) assert.deepEqual(bookingsToFinish(data([stay('a', '2027-03-08', '2027-03-10', { status })])), []);
});

test('an open booking stays however old it is, a done one only for a week', () => {
  const rows = [stay('new', '2027-03-09', '2027-03-09'), stay('old', '2026-01-01', '2026-01-02'),
    stay('week', '2027-03-03', '2027-03-03', { status: 'done' }), stay('gone', '2027-03-02', '2027-03-02', { status: 'done' })];
  assert.deepEqual(ids(bookingsToFinish({ bookings: rows, invoices: [], clients: [], today })), ['old', 'week', 'new']);
});

test('the key is not asked for while the same client has another stay ahead', () => {
  const ended = stay('a', '2027-03-08', '2027-03-10');
  const held = bookings => finishSteps(ended, { bookings: [ended, ...bookings], invoices: [], clients: [client()], today }).keyHeld;
  assert.equal(held([]), true);
  assert.equal(held([stay('b', '2027-03-15', '2027-03-16', { status: 'pending' })]), false);
  assert.equal(held([stay('b', '2027-03-15', '2027-03-16', { status: 'cancelled' })]), true);
  assert.equal(held([stay('b', '2027-03-15', '2027-03-16', { clientId: 'c2' })]), true);
});

test('not invoiced yet leaves out linked and unfinished stays, and keeps old ones apart', () => {
  const ended = stay('a', '2027-03-05', '2027-03-08');
  const names = (booking, invoices = []) => notInvoiced([booking], invoices, today).map(row => row.booking.id);
  assert.deepEqual(names(ended), ['a']);
  assert.deepEqual(names(ended, [{ bookingId: 'a' }]), []);
  const recent = (last) => notInvoiced([stay('a', '2024-02-01', last)], [], today)[0].recent;
  assert.deepEqual([recent('2027-02-24'), recent('2027-02-23'), recent('2024-02-02')], [true, false, false]);
  assert.deepEqual(names(stay('a', '2027-03-09', today)), []);
  assert.deepEqual(names(stay('a', '2027-03-09', today, { status: 'done' })), ['a']);
  assert.deepEqual(names({ ...ended, status: 'cancelled' }), []);
});

test('an invoice typed without its booking is pointed out, and never hides the stay', () => {
  const ended = stay('a', '2027-03-05', '2027-03-08');
  const typed = invoice => { assert.equal(notInvoiced([ended], [invoice], today).length, 1); return !!typedInvoice(ended, [invoice], today); };
  assert.equal(typed({ clientId: 'c1', dateSaved: '2027-03-08' }), true);
  assert.equal(typed({ toName: ' ana ', dateSaved: '2027-03-01' }), true);
  assert.equal(typed({ clientId: 'c1', dateSaved: '2027-01-08' }), false);
  assert.equal(typed({ clientId: 'c2', toName: 'Ana', dateSaved: '2027-03-08' }), false);
  assert.equal(typed({ bookingId: 'z', clientId: 'c1', dateSaved: '2027-03-08' }), false);
});

test('a booking the sitter said needs no invoice counts as billed', () => {
  const done = stay('a', '2027-03-08', '2027-03-10', { status: 'done' });
  assert.deepEqual(bookingsToFinish({ bookings: [done], invoices: [], clients: [], today, noInvoice: id => id === 'a' }), []);
});

test('the thank-you message names the pets', () => {
  assert.match(thankYouMessage('Ana', ['Mochi', 'Luna', 'Coco']), /^Hi Ana! Thank you for trusting me with Mochi, Luna and Coco\. 🐾/);
  assert.match(thankYouMessage('', []), /^Hi! Thank you for trusting me with your pets\./);
});

test('a stay that is over and invoiced is never asked about again, unless the key is still here', () => {
  const over = stay('a', '2027-03-01', '2027-03-05'), bill = [{ id: 'i', bookingId: 'a' }];
  const list = (booking, invoices, keyStatus) => ids(bookingsToFinish({ bookings: [booking], invoices, clients: [client({ keyStatus })], today }));
  assert.deepEqual(list(over, bill, 'none'), []);
  assert.deepEqual(list(over, bill, 'received'), ['a']);
  assert.deepEqual(list(over, [], 'none'), ['a']);
  const closed = (booking, invoices) => finishSteps(booking, { bookings: [booking], invoices, clients: [], today }).closed;
  assert.equal(closed(over, bill), true);
  assert.equal(closed(over, []), false);
  assert.equal(closed(stay('a', '2027-03-08', today), bill), false, 'its last visits are today');
});

test('the key goes back on the last day only, and not while another stay is ahead', () => {
  const a = stay('a', '2027-03-08', '2027-03-10'), b = stay('b', '2027-04-01', '2027-04-02', { status: 'pending' });
  assert.equal(keyGoesBack(a, client(), [a], '2027-03-10'), true);
  assert.equal(keyGoesBack(a, client(), [a], '2027-03-09'), false);
  assert.equal(keyGoesBack(a, client(), [a, b], '2027-03-10'), false);
  assert.equal(keyGoesBack(a, client({ keyStatus: 'pending' }), [a], '2027-03-10'), false);
  assert.equal(keyGoesBack(a, undefined, [a], '2027-03-10'), false);
});

test('one key that the sitter keeps is one row, not one for every old stay', () => {
  const old = ['2026-10', '2026-11', '2027-01', '2027-02'].map((month, i) => stay('s' + i, month + '-01', month + '-03'));
  const invoices = old.map(row => ({ id: 'i' + row.id, bookingId: row.id }));
  const list = more => ids(bookingsToFinish({ bookings: old, invoices, clients: [client()], today, ...more }));
  assert.deepEqual(list(), ['s3']);
  assert.deepEqual(list({ invoices: invoices.slice(1) }), ['s0', 's3'], 'a stay with no invoice always stays listed');
});
