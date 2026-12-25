import test from 'node:test';
import assert from 'node:assert/strict';
import { calcLine, calcSavedLine, isErrandLine, splitOverpayment, calcDaySubtotal, calcDayTotal, calcDayDiscount, applyDiscount } from './calculations.js';
import { importBookingLines, staleErrandLines } from './invoiceLogic.js';

const sum = lines => lines.reduce((s, l) => s + calcLine(l).finalAmount, 0);
const range = (a, b) => {
  const out = []; const d = new Date(a + 'T00:00:00'); const e = new Date(b + 'T00:00:00');
  while (d <= e) { out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); d.setDate(d.getDate() + 1); }
  return out;
};
const day = (date, service = 'Basic Visit|200', extraPets = 0, extra = {}) => ({ date, service, extraPets,
  specialNeeds: 0, distance: 0, extraVisit: 0, dayDiscount: 0, discounts: {}, ...extra });
// Same rule ScheduleView uses for the stored booking total.
const bookingTotal = (days, discount) => days.some(d => calcDayDiscount(d) > 0)
  ? days.reduce((s, d) => s + calcDayTotal(d), 0)
  : applyDiscount(days.reduce((s, d) => s + calcDaySubtotal(d), 0), days.length, discount);
const booking = (daySchedule, discount) => ({ daySchedule, discount, total: bookingTotal(daySchedule, discount) });

test('manual line named "Errand run" is rate × days; imported errand lines use their amount', () => {
  assert.equal(calcLine({ customName: 'Errand run', customRate: '150', days: 2 }).finalAmount, 300);
  assert.equal(calcLine({ customName: 'Pet food', isErrand: true, amount: 420, days: 1, customRate: '' }).finalAmount, 420);
  assert.equal(calcLine({ customName: 'Pet food', _errandId: 'e1', amount: 420, customRate: '' }).finalAmount, 420);
  assert.equal(isErrandLine({ customName: 'Errands / Pabili' }), false);
});

test('saved invoices: old unflagged "errand" lines keep their old reading, new ones use the flag', () => {
  assert.equal(calcSavedLine({ customName: 'Errand run', customRate: '150', days: 2 }).finalAmount, 0);
  assert.equal(calcSavedLine({ customName: 'Errand run', customRate: '150', days: 2, isErrand: false }).finalAmount, 300);
  assert.equal(calcSavedLine({ customName: 'Food', isErrand: true, amount: 99 }).finalAmount, 99);
  assert.equal(calcSavedLine({ customName: 'Basic Visit', customRate: '200', days: 3 }).finalAmount, 600);
});

test('overpayment becomes a tip and keeps centavos', () => {
  assert.deepEqual(splitOverpayment(2800, 3000, 0), { paid: 2800, tip: 200, extra: 200 });
  assert.deepEqual(splitOverpayment(2800, 1500.5, 20), { paid: 1500.5, tip: 20, extra: 0 });
  assert.deepEqual(splitOverpayment(150.25, 200, 10.5), { paid: 150.25, tip: 60.25, extra: 49.75 });
});

test('booking import: skipped day, twice-a-day + extra pet, Dec→Jan, one-day match the booking', () => {
  const jo = booking(range('2026-12-20', '2026-12-27').filter(d => d !== '2026-12-25').map(d => day(d, 'Twice-a-day Visit|350', 1)));
  assert.equal(sum(importBookingLines(jo)), 2800);
  assert.match(importBookingLines(jo)[0].note, /December 20-24, 26-27/);
  const ana = booking(range('2026-12-30', '2027-01-02').map(d => day(d)));
  const lines = importBookingLines(ana);
  assert.equal(sum(lines), 800);
  assert.equal(lines[0].note, '(December 30-31 / January 1-2)');
  assert.equal(sum(importBookingLines(booking([day('2026-12-24', 'Play & Visit|250')]))), 250);
});

test('booking-wide ₱/day discount over several services matches the stored total', () => {
  const b = booking([...range('2026-12-20', '2026-12-22').map(d => day(d)), ...range('2026-12-23', '2026-12-24').map(d => day(d, 'Play & Visit|250'))],
    { mode: 'rate_flat', value: 20, appliesTo: 'service', label: 'Promo' });
  assert.equal(b.total, 1000);
  const lines = importBookingLines(b);
  assert.equal(sum(lines), 1000);
  assert.ok(lines.every(l => !l.discountLabel || l.discountLabel === 'Promo'));
});

test('booking-wide discount larger than the target charge spills to other lines', () => {
  const b = booking(range('2026-12-20', '2026-12-23').map(d => day(d, 'Basic Visit|200', 1)), { mode: 'rate_flat', value: 60, appliesTo: 'extraPets' });
  assert.equal(b.total, 760);
  assert.equal(sum(importBookingLines(b)), 760);
});

test('booking-wide discount that already matched keeps the same line', () => {
  const b = booking(range('2026-12-20', '2026-12-23').map(d => day(d, 'Basic Visit|200', 1)), { mode: 'rate_flat', value: 20, appliesTo: 'service' });
  const lines = importBookingLines(b);
  assert.equal(sum(lines), 920);
  assert.equal(lines[0].discountMode, 'rate_flat');
  assert.equal(lines[0].discountValue, 20);
});

test('older booking whose stored total follows another rule keeps the old import', () => {
  const days = range('2026-12-20', '2026-12-23').map(d => day(d, 'Basic Visit|200', 1));
  const b = { daySchedule: days, discount: { mode: 'rate_flat', value: 60, appliesTo: 'extraPets' }, total: 800 };
  assert.equal(sum(importBookingLines(b)), 800);
  const noTotal = { daySchedule: days, discount: b.discount };
  assert.equal(sum(importBookingLines(noTotal)), 800);
});

test('per-day discount bigger than its charge carries onto the same day', () => {
  const b = booking([day('2026-12-20', 'Basic Visit|200', 1, { discounts: { service: { amount: 300, label: 'free' } } }), day('2026-12-21', 'Basic Visit|200', 1)]);
  assert.equal(b.total, 250);
  assert.equal(sum(importBookingLines(b)), 250);
});

test('legacy bookings (only date, or start/end without daySchedule) still import', () => {
  const one = importBookingLines({ date: '2026-12-24', service: 'Play & Visit|250', days: 1 });
  assert.equal(sum(one), 250);
  assert.match(one[0].note, /Dec/);
  const multi = importBookingLines({ startDate: '2026-12-20', endDate: '2026-12-22', service: 'Basic Visit|200', days: 3, extraPets: 1,
    discount: { mode: 'total_flat', value: 100, appliesTo: 'service' }, total: 650 });
  assert.equal(sum(multi), 650);
  // Old rule: a discount for extra pets on a booking without extra pets was dropped.
  const drop = importBookingLines({ date: '2026-12-24', service: 'Basic Visit|200', days: 1, discount: { mode: 'total_flat', value: 50, appliesTo: 'extraPets' } });
  assert.equal(sum(drop), 200);
});

test('errand lines that are deleted or billed elsewhere block the save; this draft\'s own re-save does not', () => {
  const lines = [{ _errandId: 'e1' }, { _errandId: 'e2' }, { customName: 'Basic' }];
  const errands = [{ id: 'e1', isBilled: false }, { id: 'e2', isBilled: true }];
  assert.deepEqual(staleErrandLines(lines, errands, [], 'd1').map(l => l._errandId), ['e2']);
  assert.deepEqual(staleErrandLines(lines, errands, [{ id: 'draft-d1', sourceDraftId: 'd1', lineItems: [{ _errandId: 'e2' }] }], 'd1'), []);
  assert.deepEqual(staleErrandLines([{ _errandId: 'gone' }], errands, [], 'd1').length, 1);
});
