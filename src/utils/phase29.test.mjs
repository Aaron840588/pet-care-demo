import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingCost, openDays, sameAsStored, savedDifference, normalizeDay } from './scheduleLogic.js';
import { changedErrandLines } from './invoiceLogic.js';
import { missedVisits, unticked } from './missedVisits.js';
import { dailyVisits } from './visitProgress.js';
import { reportToOpen } from './reportQueue.js';

const DEFAULT = 'Basic Visit|200';
const day = '2026-12-24';
// Opens a booking, lets `edit` change its days, and gives the booking as the form saves it.
const save = (booking, edit = days => days, discount = booking.discount) => {
  const { days, perDay, total } = bookingCost(edit(openDays(booking, DEFAULT)), discount, booking.daySchedule, savedDifference(booking, DEFAULT));
  return { ...booking, daySchedule: days, total, discount: perDay ? undefined : discount };
};

test('opening and saving an older booking keeps its price, every time', () => {
  const shapes = [
    { service: 'Basic Visit|250', startDate: day, endDate: day, total: 400 },
    { service: 'Basic Visit', startDate: day, endDate: day, total: 250 },
    { service: 'Basic Visit', date: day, total: 250 },
    { startDate: day, total: 350 },
    { service: 'Basic Visit|200', startDate: day, endDate: '2026-12-26', total: 500 },
    { service: 'Basic Visit', startDate: day, endDate: '2026-12-26', total: 100 },
    { service: 'Basic Visit|200', startDate: day, endDate: '2026-12-26', finalTotal: 700 },
    { daySchedule: [{ date: day, service: 'Basic Visit|250' }], total: 400 },
    { service: 'Basic Visit|200', startDate: day, endDate: '2026-12-25', total: 390, discount: { mode: 'total_flat', value: 50 } },
  ];
  for (const booking of shapes) {
    const price = booking.total ?? booking.finalTotal;
    let saved = save(booking);
    assert.equal(saved.total, price, JSON.stringify(booking));
    saved = save(saved, days => days.map(d => ({ ...d, visitTimes: ['08:00'] }))); // only a time added
    assert.equal(saved.total, price);
    assert.equal(save(saved).total, price, 'and opened once more');
  }
});

test('a booking whose days add up has nothing kept, and one never priced is counted', () => {
  for (const booking of [
    { service: 'Basic Visit|200', startDate: day, endDate: '2026-12-25', total: 400 },
    { service: 'Basic Visit|200', startDate: day, endDate: '2026-12-25', total: 360, discount: { mode: 'rate_flat', value: 20 } },
    { service: 'Basic Visit|200', startDate: day, total: 0 }, { service: 'Basic Visit|200', startDate: day },
    { service: 'Basic Visit|200', startDate: day, total: '' }, { service: 'Basic Visit|200', startDate: day, total: 'TBD' },
  ]) assert.equal(savedDifference(booking, DEFAULT), null, JSON.stringify(booking));
  assert.equal(savedDifference(null), null);
  assert.equal(save({ service: 'Basic Visit|200', startDate: day, total: 0 }).total, 200);
});

test('changing days of an older booking counts from the price it had', () => {
  const more = days => [...days, normalizeDay({ ...days[0], date: '2026-12-30' })];
  const agreed = { service: 'Basic Visit|250', startDate: day, total: 400 };
  assert.equal(save(agreed, more).total, 650);
  const lower = { service: 'Basic Visit|250', startDate: day, total: 200 };
  assert.equal(save(lower, more).total, 450);
  const unpriced = { service: 'Basic Visit', startDate: day, endDate: '2026-12-25', total: 500 };
  assert.equal(save(unpriced, more).total, 750);
  assert.equal(save(unpriced, days => days.slice(1)).total, 250);
  const choose = n => days => days.map((d, i) => (i < n ? { ...d, service: 'Basic Visit|200' } : d));
  assert.equal(save(unpriced, choose(1)).total, 450);
  assert.equal(save(save(unpriced, choose(1))).total, 450);
  assert.equal(save(unpriced, choose(2)).total, 400, 'every day has a price now, so the old one goes');
  // "Use ₱250 instead"
  assert.equal(bookingCost(openDays(agreed), undefined, undefined, null).total, 250);
});

test('an errand changed after it was added to an invoice is noticed', () => {
  const errand = { id: 'e1', clientId: 'c1', title: 'Cat food', amount: 300 };
  const line = { id: 'l1', _errandId: 'e1', amount: 300, _errandAmount: 300 };
  const kinds = (change, item = line, client = 'c1') => changedErrandLines([{ id: 'l0', customName: 'Basic Visit' }, item], [{ ...errand, ...change }], client).map(row => row.kind);
  assert.deepEqual(kinds({}), []);
  assert.deepEqual(kinds({ title: 'Litter' }), []);
  assert.deepEqual(kinds({ amount: 350 }), ['amount']);
  assert.deepEqual(kinds({ clientId: 'c2', amount: 350 }), ['client']);
  assert.deepEqual(kinds({ clientId: null }), ['client']);
  assert.deepEqual(kinds({}, { ...line, amount: 280 }), [], 'the sitter typed another amount on the invoice themselves');
  assert.deepEqual(kinds({ amount: 350 }, { id: 'l1', _errandId: 'e1', amount: 300 }), ['amount'], 'draft from an older version');
  assert.deepEqual(changedErrandLines([line], [], 'c1'), [], 'a deleted errand has its own message');
});

test('Last night counts visits, not bookings', () => {
  const booking = { id: 'b1', clientId: 'c1', status: 'active', startDate: day, endDate: day, service: 'Twice-a-day Visit|350' };
  const rows = change => missedVisits([{ ...booking, ...change }], [{ id: 'c1', name: 'Sample' }], day, new Set(['b1']));
  const keys = rows({})[0].checks.map(check => check.key);
  assert.equal(unticked(rows({})), 2);
  assert.equal(unticked(rows({ visitChecks: { [keys[0]]: true } })), 1);
  assert.equal(unticked(rows({ visitChecks: { [keys[0]]: true, [keys[1]]: true } })), 0);
  assert.equal(unticked([{ checks: [] }]), 1);
});

test('Report opens the visit the sitter just finished', () => {
  const slots = done => [1, 2, 3].map(index => ({ index, done: done.includes(index) }));
  const pick = (done, sent, next) => reportToOpen(slots(done), slot => (sent.includes(slot.index) ? 'sent' : 'unchecked'), next)?.index;
  assert.equal(pick([], [], 1), 1);
  assert.equal(pick([1], [], 2), 1);
  assert.equal(pick([1], [1], 2), 2);
  assert.equal(pick([1, 2], [], 3), 2);
  assert.equal(pick([1, 2], [2], 3), 1);
  assert.equal(pick([1, 2, 3], []), 3);
  assert.equal(pick([1, 2, 3], [1, 2, 3]), 1);
  assert.equal(reportToOpen([], () => 'unchecked', 1), undefined);
});

// Example: charges of an older booking stand on the booking, not on a day.
test('saving an older booking keeps its visits, charges and times', () => {
  const visits = booking => dailyVisits([{ id: 'b', status: 'active', ...booking }], [], day)[0];
  const old = { startDate: day, endDate: day, service: 'Basic Visit|250', extraVisit: 150, total: 400 };
  assert.equal(savedDifference(old), null, 'the extra visit explains the price');
  assert.equal(visits(old).checks.length, 2);
  assert.equal(visits(save(old)).checks.length, 2);
  assert.equal(visits(save(save(old))).checks.length, 2);
  const full = { startDate: day, endDate: '2026-12-25', service: 'Basic Visit|200', specialNeeds: 30, specialNeedsNote: 'Insulin', distance: 45.5,
    extraPets: 1, dayDiscount: 20, dayDiscountNote: 'Suki', visitTimes: ['08:00'], visitEnds: ['09:00'], total: 611 };
  const saved = save(full);
  assert.equal(saved.total, 611);
  assert.equal(savedDifference(full), null);
  for (const key of ['specialNeeds', 'specialNeedsNote', 'distance', 'extraPets', 'visitTimes', 'visitEnds']) assert.deepEqual(saved.daySchedule[1][key], full[key], key);
  assert.deepEqual(visits(saved).times, visits(full).times);
  // Charged once for the whole stay: every day still has two visits, and the price stays.
  const once = { startDate: day, endDate: '2026-12-26', service: 'Basic Visit|200', extraVisit: 150, total: 750 };
  assert.equal(save(once).total, 750);
  assert.equal(visits(save(once)).checks.length, 2);
  // Words where an amount belongs are left alone.
  assert.equal(save({ ...old, extraVisit: 0, total: 250, specialNeeds: 'Insulin at 8' }).total, 250);
});

test('editing only notes or status leaves an older booking stored as it was', () => {
  const old = { startDate: day, endDate: day, service: 'Basic Visit|250', extraVisit: 150, total: 400 };
  const cost = (booking, edit = days => days) => bookingCost(edit(openDays(booking)), undefined, undefined, savedDifference(booking));
  const same = (booking, edit) => { const { days, total } = cost(booking, edit); return sameAsStored(booking, days, total); };
  assert.equal(same(old), true);
  assert.equal(same({ ...old, service: 'Basic Visit', extraVisit: 0, total: 250 }), true);
  assert.equal(same(old, days => days.map(d => ({ ...d, visitTimes: ['08:00'] }))), false);
  assert.equal(same({ ...old, total: 0 }), false, 'a price that was never set is saved');
  assert.equal(same({ ...old, total: undefined, finalTotal: 400 }), false);
  assert.equal(same({ daySchedule: openDays(old), total: 400 }), false);
});
