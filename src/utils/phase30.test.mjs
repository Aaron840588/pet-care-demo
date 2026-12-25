import test from 'node:test';
import assert from 'node:assert/strict';
import { calcLine } from './calculations.js';
import { importBookingLines, invoiceLines } from './invoiceLogic.js';
import { bookingMark, invoicesToCheck, sameBilling, updatedInvoice } from './invoiceCheck.js';
import { bookingCost, openDays, savedDifference } from './scheduleLogic.js';

const sum = lines => lines.reduce((total, line) => total + calcLine(line).finalAmount, 0);
const stay = (last, more) => ({ id: 'b', status: 'active', startDate: '2026-12-24', endDate: last, service: 'Basic Visit|200', ...more });
const edited = booking => ({ ...booking, daySchedule: bookingCost(openDays(booking), booking.discount, undefined, savedDifference(booking)).days });

test('an invoice from an older booking has every charge of the booking', () => {
  for (const booking of [
    stay('2026-12-24', { extraVisit: 150, total: 350 }),
    stay('2026-12-26', { extraVisit: 150, distance: 20, extraPets: 1, total: 1260 }),
    stay('2026-12-25', { specialNeeds: 30, specialNeedsNote: 'Insulin', total: 460 }),
    stay('2026-12-25', { dayDiscount: 20, dayDiscountNote: 'Suki', total: 360 }),
    stay('2026-12-25', { distance: 50, total: 480, discount: { mode: 'total_flat', value: 20 } }),
  ]) {
    assert.equal(sum(invoiceLines(booking)), booking.total, JSON.stringify(booking));
    assert.equal(sum(invoiceLines(edited(booking))), booking.total, 'the same after an edit');
  }
  assert.deepEqual(invoiceLines(stay('2026-12-24', { extraVisit: 150, total: 350 })).map(line => line.customName), ['Basic Visit', 'Extra Visit']);
});

test('when the charges do not explain the price, the lines stay as they were', () => {
  const once = stay('2026-12-26', { extraVisit: 150, total: 750 }); // charged once, not per day
  assert.equal(sum(invoiceLines(once)), 600);
  assert.equal(sum(invoiceLines(stay('2026-12-24', { extraVisit: 150 }))), 200);
  const plain = stay('2026-12-26', { total: 600 });
  assert.equal(invoiceLines(plain).length, 1);
  assert.equal(sum(invoiceLines(plain)), 600);
});

test('a service saved without its price gets the booking price on the invoice', () => {
  const booking = stay('2026-12-25', { service: 'Basic Visit', total: 500 });
  for (const row of [booking, edited(booking)]) {
    assert.deepEqual(invoiceLines(row).map(line => [line.customRate, line.days]), [['250', 2]]);
    assert.equal(sum(invoiceLines(row)), 500);
  }
  assert.equal(sum(invoiceLines(stay('2026-12-26', { service: 'Basic Visit', total: 100 }))), 0, 'does not divide, so the sitter types it');
  assert.equal(sum(invoiceLines(stay('2026-12-24', { service: 'Meet|0', total: 0 }))), 0);
});

test('editing an older booking does not ask for its invoice, a real change does', () => {
  // The mark an invoice got before: only the service and extra pets were read.
  const plainMark = ({ extraVisit: _a, distance: _b, ...booking }) => bookingMark(booking);
  const ask = (mark, booking) => invoicesToCheck([{ id: 'i', bookingId: 'b', bookingMark: mark, total: 1 }], [booking]).size;
  for (const booking of [stay('2026-12-24'), stay(undefined), stay('2026-12-26'), stay('2026-12-26', { extraPets: 1 })]) {
    const mark = bookingMark(booking), after = edited(booking);
    assert.equal(ask(mark, booking), 0);
    assert.equal(ask(mark, after), 0, JSON.stringify(booking));
    assert.equal(ask(mark, { ...after, status: 'cancelled' }), 1);
    assert.equal(ask(mark, { ...after, daySchedule: after.daySchedule.map(day => ({ ...day, service: 'Basic Visit|250' })) }), 1);
    assert.equal(ask(mark, { ...after, daySchedule: [...after.daySchedule, { ...after.daySchedule[0], date: '2026-12-29' }] }), 1);
    assert.equal(ask(mark, { ...after, daySchedule: after.daySchedule.map(day => ({ ...day, extraVisit: 150 })) }), 1);
  }
  const three = stay('2026-12-26');
  assert.equal(ask(bookingMark(three), { ...edited(three), daySchedule: edited(three).daySchedule.filter((_, i) => i !== 1) }), 1, 'a skipped day');
  const extra = stay('2026-12-24', { extraVisit: 150, total: 350 });
  assert.equal(ask(plainMark(extra), extra), 0, 'an invoice from before this update stays quiet');
  assert.equal(sameBilling('', extra), false);
});

test('updating an invoice from an older booking never makes it ₱0', () => {
  const booking = stay('2026-12-25', { service: 'Basic Visit', total: 500 });
  const invoice = { id: 'i', bookingId: 'b', total: 250, paid: 0, lineItems: importBookingLines(booking) };
  assert.equal(updatedInvoice(invoice, { booking, others: 0 }).total, 500);
});

test('"Update invoice" says when the services do not come to the price agreed on', () => {
  const invoice = booking => ({ id: 'i', bookingId: 'b', total: 250, paid: 0, lineItems: importBookingLines(booking) });
  const old = stay('2026-12-24', { service: 'Basic Visit', total: 250 });
  const row = edited(old).daySchedule[0];
  // ₱150 visit added: the booking says ₱400, its lines only ₱150.
  const now = { ...edited(old), total: 400, daySchedule: [{ ...row, extraVisit: 150 }] };
  const next = updatedInvoice(invoice(old), { booking: now, others: 0 });
  assert.equal(next.agreed, 400);
  assert.equal(next.bookingLines, 150);
  const plain = stay('2026-12-25', { total: 400 });
  assert.equal(updatedInvoice(invoice(plain), { booking: plain, others: 0 }).agreed, null);
  assert.equal(updatedInvoice(invoice(plain), { booking: { ...plain, total: undefined }, others: 0 }).agreed, null);
});
