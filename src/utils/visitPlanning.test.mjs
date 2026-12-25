import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatPlan, offsetDate, weekAhead, visitMessage, paymentMessage } from './visitPlanning.js';
import { notesPatch } from './clientNotes.js';
import { COLLECTION_KEYS, makeBackup, parseBackup, planRestore } from './backup.js';
import { summarizeInvoices } from './earnings.js';
import { calcDayTotal } from './calculations.js';

const once = 'Basic Visit|200';
const twice = 'Twice-a-day Visit|350';
const today = '2026-12-30';
const booking = { id: 'existing', clientId: 'c', notes: 'private', status: 'active',
  startDate: today, endDate: '2027-01-02', visitChecks: { d20261230_v1: true },
  daySchedule: [{ date: '2027-01-02', service: once, extraVisit: 90, dayDiscount: 50 },
    { date: today, service: twice, time: 'legacy', extraPets: 1 }] };

test('repeat keeps gaps, prices and extras but no previous progress, notes or discounts', () => {
  const snapshot = structuredClone(booking);
  const days = repeatPlan(booking, '2028-02-27');
  assert.deepEqual(days.map(d => d.date), ['2028-02-27', '2028-03-01']);
  assert.deepEqual(days.map(d => d.service), [twice, once]);
  assert.equal(days[0].extraPets, 1);
  assert.equal(calcDayTotal(days[1]), 290);
  assert.equal(days.some(d => 'time' in d || 'visitChecks' in d || 'notes' in d || 'id' in d), false);
  days[0].discounts.service.amount = 10;
  assert.deepEqual(booking, snapshot);
});

test('legacy bookings repeat without silently truncating invalid or oversized plans', () => {
  const legacy = { startDate: today, endDate: '2027-01-01', service: once };
  assert.equal(repeatPlan(legacy, today).length, 3);
  assert.equal(repeatPlan({ date: today, service: once }, today).length, 1);
  assert.deepEqual(repeatPlan({ ...legacy, endDate: '2027-09-20' }, today), []);
  assert.deepEqual(repeatPlan(booking, '2027-02-29'), []);
  assert.deepEqual(repeatPlan({ ...booking, daySchedule: [booking.daySchedule[0], booking.daySchedule[0]] }, today), []);
});

test('weekly and tomorrow counts honor tentative, skipped, custom and cancelled visits across years', () => {
  const tomorrow = offsetDate(today, 1);
  const days = weekAhead([booking,
    { date: tomorrow, service: twice, status: 'tentative' },
    { date: tomorrow, service: once, status: 'cancelled' },
    { date: tomorrow, service: 'Custom|300' }], today);
  assert.equal(days.length, 7);
  assert.equal(days[0].confirmed, 2);
  assert.equal(days[1].confirmed, 0);
  assert.equal(days[1].tentative, 2);
  assert.equal(days[1].unknown, 1);
  assert.equal(days[2].entries.length, 0);
  assert.equal(days[3].confirmed, 2);
  assert.equal(weekAhead([], today, 7)[0].date, '2027-01-06');
});

test('notes transaction preserves unrelated data and rejects stale or deleted profiles', () => {
  const original = { care: 'First', futureField: 'keep' };
  const row = { name: 'Jo', notes: 'General', quickNotes: original };
  const patch = notesPatch(row, original, { care: 'Updated' });
  assert.deepEqual(patch, { quickNotes: { care: 'Updated', futureField: 'keep' } });
  assert.equal(row.quickNotes.care, 'First');
  assert.throws(() => notesPatch(row, { care: 'Older' }, {}));
  assert.throws(() => notesPatch(null, original, {}));
});

test('client messages only include public details and never assume an uncompleted visit', () => {
  const pets = [{ name: 'Spot', notes: 'Private', medications: [{ name: 'Private' }] }, 'Milo'];
  const draft = visitMessage('Jo', pets, [{ checked: true }, { checked: false }]);
  assert.match(draft, /Spot, Milo/);
  assert.match(draft, /1 of 2/);
  assert.doesNotMatch(draft, /Private/);
  assert.doesNotMatch(visitMessage('Jo', pets, []), /completed/);
  const msg = paymentMessage({ toName: 'Jo', total: '1200.25', paid: 500, tip: 50, notes: 'Private' });
  assert.match(msg, /₱700.25/);
  assert.doesNotMatch(msg, /Private/);
});

test('new notes and repeats round-trip with all historical invoices and no duplicate restoration', () => {
  const records = Object.fromEntries(COLLECTION_KEYS.map(k => [k, []]));
  records.clients = [{ id: 'c', name: 'Jo', quickNotes: { entry: 'Side gate' } }];
  records.bookings = [booking, { id: 'new', startDate: '2027-01-20', dateOnly: true,
    daySchedule: repeatPlan(booking, '2027-01-20') }];
  records.invoices = Array.from({ length: 701 }, (_, i) => ({ id: String(i), total: 100, paid: 70, tip: 2 }));
  const backup = parseBackup(makeBackup(records, []));
  for (const key of COLLECTION_KEYS) assert.deepEqual(backup[key], records[key]);
  assert.equal(planRestore(backup, records, []).records.length, 0);
  assert.deepEqual(summarizeInvoices(backup.invoices), {
    count: 701, total: 70100, paid: 49070, tip: 1402, outstanding: 21030, collected: 50472,
  });
});
