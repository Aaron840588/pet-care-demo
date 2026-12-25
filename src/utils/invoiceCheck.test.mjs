import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingMark, invoicesToCheck, updatedInvoice } from './invoiceCheck.js';
import { importBookingLines } from './invoiceLogic.js';
import { calcLine } from './calculations.js';

const days = (from, count, more = {}) => Array.from({ length: count }, (_, i) =>
  ({ date: `2027-03-${String(from + i).padStart(2, '0')}`, service: 'Basic Visit|250', ...more }));
const booking = (daySchedule, more = {}) => ({ id: 'b1', clientId: 'c1', status: 'active', daySchedule,
  startDate: daySchedule[0].date, endDate: daySchedule.at(-1).date, ...more });
const invoiceFor = (b, more = {}) => {
  const lineItems = importBookingLines(b).map(line => ({ ...line, isErrand: false }));
  return { id: 'i1', bookingId: b.id, bookingMark: bookingMark(b), lineItems, paid: 0, tip: 0,
    total: lineItems.reduce((sum, line) => sum + calcLine(line).finalAmount, 0), ...more };
};
const kind = (invoice, b, others = []) => invoicesToCheck([invoice, ...others], [b]).get(invoice.id)?.kind;
const check = (invoice, b) => invoicesToCheck([invoice], [b]).get(invoice.id);

test('the saved mark never changes for the same booking', () => {
  // Marks are stored on invoices. If this fails, use a new version number instead
  // of a new value here, or every open invoice would ask to be checked.
  assert.equal(bookingMark(booking(days(1, 4))), '1:21iggeodlco');
  assert.equal(bookingMark({ id: 'x', status: 'done', service: 'Play & Visit|250', startDate: '2026-12-27', endDate: '2026-12-29', days: 3, extraPets: 1 }), '1:13p5zlatuz');
});

test('only what is billed counts as a change', () => {
  const b = booking(days(1, 4));
  const invoice = invoiceFor(b);
  assert.equal(kind(invoice, b), undefined);
  assert.equal(kind(invoice, { ...b, status: 'done', notes: 'x', timeText: '9 AM', clientName: 'New name' }), undefined);
  assert.equal(kind(invoice, booking(days(1, 4, { time: '9:00 AM' }))), undefined);
  assert.equal(kind(invoice, booking([...days(1, 4)].reverse())), undefined);
  assert.equal(kind(invoice, booking(days(1, 3))), 'changed');
  assert.equal(kind(invoice, booking(days(2, 4))), 'changed');
  assert.equal(kind(invoice, booking(days(1, 4, { extraPets: 1 }))), 'changed');
  assert.equal(kind(invoice, booking(days(1, 4, { service: 'Basic Visit|300' }))), 'changed');
  assert.equal(kind(invoice, { ...b, status: 'cancelled' }), 'cancelled');
  assert.equal(kind(invoice, { ...b, status: 'canceled' }), 'cancelled');
});

test('a paid invoice is still questioned, and nothing is guessed about a missing booking', () => {
  const b = booking(days(1, 4));
  const paid = invoiceFor(b, { paid: 1000 });
  assert.equal(kind(paid, booking(days(1, 3))), 'changed');
  assert.equal(invoicesToCheck([paid], []).size, 0);
  assert.equal(invoicesToCheck([{ id: 'x', total: 5 }], [b]).size, 0);
});

test('invoices from before this update stay quiet unless money is due and the days differ', () => {
  const b = booking(days(1, 4));
  const old = { ...invoiceFor(b), bookingMark: undefined };
  assert.equal(kind(old, b), undefined);
  assert.equal(kind(old, booking(days(1, 4, { service: 'Basic Visit|300' }))), undefined);
  assert.equal(kind(old, booking(days(1, 3))), 'changed');
  assert.equal(kind({ ...old, paid: 1000 }, booking(days(1, 3))), undefined);
  assert.equal(kind(old, { ...b, status: 'cancelled' }), 'cancelled');
  assert.equal(kind({ ...old, paid: 1000 }, { ...b, status: 'cancelled' }), undefined);
  assert.equal(kind({ ...old, lineItems: undefined }, booking(days(1, 3))), undefined);
  assert.equal(kind({ ...old, bookingMark: '9:later' }, b), undefined);
  // Two invoices for one stay (a first half, a second half) are not a change.
  assert.equal(kind(old, booking(days(1, 3)), [{ ...old, id: 'i2' }]), undefined);
});

test('updating takes the booking as it is now and keeps errands and their own lines', () => {
  const b = booking(days(1, 4, { extraPets: 1 }));
  const errand = { id: 'e', customName: 'Cat food', customRate: '', amount: 320.5, _errandId: 'e1', isErrand: true };
  const own = { id: 'o', customName: 'Key delivery', customRate: '100', days: 1, isErrand: false };
  const saved = invoiceFor(b);
  const invoice = { ...saved, lineItems: [own, ...saved.lineItems, errand], total: saved.total + 420.5 };
  const copy = structuredClone(invoice);
  const shorter = booking(days(1, 3, { extraPets: 1 }));
  const next = updatedInvoice(invoice, check(invoice, shorter));
  assert.deepEqual(next.lineItems.map(line => [line.customName, line.days]),
    [['Key delivery', 1], ['Basic Visit', 3], ['Additional +1 Pet', 3], ['Cat food', undefined]]);
  assert.equal(next.total, 3 * 300 + 420.5);
  assert.equal(next.baseServiceName, 'Key delivery, Basic Visit, Additional +1 Pet, Cat food');
  assert.equal(next.typedTotal, false);
  assert.equal(next.lostDiscount, 0);
  assert.equal(kind({ ...invoice, ...next }, shorter), undefined);
  assert.deepEqual(invoice, copy);
  assert.ok(!JSON.stringify(next.lineItems).includes('null'));
  assert.ok(next.lineItems.every(line => Object.values(line).every(value => value !== undefined)));
});

test('a discount or total they typed on the invoice is pointed out', () => {
  const b = booking(days(1, 4));
  const saved = invoiceFor(b);
  const invoice = { ...saved, total: 900, lineItems: saved.lineItems.map(line => ({ ...line, discountMode: 'total_flat', discountValue: 100 })) };
  assert.equal(updatedInvoice(invoice, check(invoice, booking(days(1, 3)))).lostDiscount, 100);
  assert.equal(updatedInvoice(invoice, check(invoice, booking(days(1, 3)))).typedTotal, false);
  assert.equal(updatedInvoice({ ...saved, total: 850 }, check(saved, booking(days(1, 3)))).typedTotal, true);
});

test('an invoice that cannot be rebuilt safely is left to the sitter', () => {
  const b = booking(days(1, 4));
  const shorter = booking(days(1, 3));
  const plain = { ...invoiceFor(b), lineItems: [{ customName: 'Visits', customRate: '1000', days: 1 }] };
  assert.equal(updatedInvoice(plain, check(plain, shorter)), null);
  const first = invoiceFor(b);
  const found = invoicesToCheck([first, { ...first, id: 'i2' }], [shorter]);
  assert.equal(found.size, 2);
  assert.equal(updatedInvoice(first, found.get('i1')), null);
});

test('days the sitter typed themselves on an older invoice are not a changed booking', () => {
  const b = booking(days(1, 5));
  const imported = { ...invoiceFor(b), bookingMark: undefined };
  // They billed 4 of the 5 days. The dates on the line are still the booking's.
  const typed = { ...imported, lineItems: imported.lineItems.map(line => ({ ...line, days: 4 })), total: 1000 };
  assert.equal(kind(typed, b), undefined);
  // The booking really changed later: ask.
  assert.equal(kind(typed, booking(days(1, 7))), 'changed');
  assert.equal(kind(typed, booking([...days(1, 2), ...days(4, 1)])), 'changed');
});
