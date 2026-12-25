import test from 'node:test';
import assert from 'node:assert/strict';
import { soonestFirst } from './bookingOrdering.mjs';
import { shownStatus } from './bookingStatus.js';
import { dayQueue, nextVisit, pinKey } from './dailyCare.js';
import { thingsToBring } from './errandBilling.js';

const today = '2027-03-10';

test('an invoiced stay reads as done only after its last day, and the saved status stays', () => {
  const billed = new Set(['a']);
  const row = (more) => ({ id: 'a', status: 'active', startDate: '2027-03-01', endDate: '2027-03-09', ...more });
  const saved = row();
  assert.equal(shownStatus(saved, today, billed), 'done');
  assert.equal(saved.status, 'active');
  assert.equal(shownStatus(row({ status: 'pending' }), today, billed), 'done');
  assert.equal(shownStatus(row({ endDate: today }), today, billed), 'active');
  assert.equal(shownStatus(row(), today, new Set()), 'active');
  assert.equal(shownStatus(row(), today), 'active');
  assert.equal(shownStatus(row({ status: 'tentative' }), today, billed), 'tentative');
  assert.equal(shownStatus(row({ status: 'cancelled' }), today, billed), 'cancelled');
  assert.equal(shownStatus(row({ daySchedule: [{ date: '2027-03-12' }, { date: '2027-03-02' }] }), today, billed), 'active');
  assert.equal(shownStatus({ id: 'a', status: 'active' }, today, billed), 'active', 'no dates');
});

test('soonest visit first, stays that are over last, and nothing is dropped', () => {
  const row = (id, startDate, endDate) => ({ id, startDate, endDate });
  const rows = [row('later', '2027-04-01', '2027-04-02'), row('old', '2026-01-01', '2026-01-02'), { id: 'nodate' },
    row('soon', '2027-03-12', '2027-03-13'), row('over', '2027-03-01', '2027-03-08'), row('now', '2027-03-01', '2027-03-30')];
  assert.deepEqual(soonestFirst(rows, today).map(b => b.id), ['now', 'soon', 'later', 'over', 'old', 'nodate']);
  assert.equal(rows[0].id, 'later', 'the list it was given is not changed');
});

test('the client the sitter chose is next until that visit is ticked', () => {
  const row = (id, marks, more) => ({ booking: { id }, name: id, times: [], uncertain: false,
    checks: marks.map((checked, i) => ({ key: 'd20270310_v' + (i + 1), checked })), ...more });
  const pick = (rows, pinned) => { const next = nextVisit(dayQueue(rows, today), pinned); return next && next.row.booking.id + next.index; };
  const pin = pinKey({ id: 'c' }, { key: 'd20270310_v1' });
  assert.equal(pick([row('a', [false]), row('c', [false, false])], pin), 'c1');
  assert.equal(pick([row('a', [false]), row('c', [true, false])], pin), 'a1');
  assert.equal(pick([row('a', [false])], pin), 'a1', 'not here today');
  assert.equal(pick([row('a', [false]), row('c', [false, false])], pinKey({ id: 'c' }, { key: 'd20270309_v1' })), 'a1', 'yesterday\'s choice');
  assert.equal(pick([row('a', [false]), row('c', [false], { uncertain: true })], pin), 'a1');
  assert.equal(pick([row('a', [true]), row('c', [true])], pin), undefined);
});

test('things to bring come from errands still to do, per client', () => {
  const errand = (clientId, title, items, status = 'pending') => ({ clientId, title, items, status });
  const bring = thingsToBring([errand('c1', 'Buy cat litter'), errand('c1', 'Groceries', [{ title: 'Cat food' }, { title: 'Untitled Item' }]),
    errand('c2', 'Bili ng dog food', [], 'done'), errand(null, 'Load'), errand('c3', 'x', ['a', 'b', 'c', 'd', 'a'].map(title => ({ title }))), errand('c4', '')]);
  assert.deepEqual([...bring], [['c1', 'To bring: cat litter, Cat food'], ['c3', 'To bring: a, b, c + 1 more']]);
  assert.equal(thingsToBring([errand('c1', 'Bilhin ang buto')]).get('c1'), 'To bring: buto');
  assert.equal(thingsToBring([errand('c1', 'Buyong bag')]).get('c1'), 'To bring: Buyong bag');
});
