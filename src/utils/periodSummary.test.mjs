import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceDay, monthBounds, summarizePeriod } from './periodSummary.js';
import { groupByMonth, summarizeInvoices } from './earnings.js';

const invoices = [
  { id: 'a', dateSaved: '2026-11-03', total: 1000, paid: 600, tip: 50 },
  { id: 'b', dateSaved: '2026-11-30T09:00:00', total: '400', paid: '400' },
  { id: 'c', dateSaved: '2026-12-01', total: 300, paid: 0 },
  { id: 'd', dateSaved: '2026-2-5', total: 100, paid: 100 },
  { id: 'e', dateSaved: '', total: 999 },
  { id: 'f', dateSaved: '2026-02-30', total: 77 },
];

test('monthly money matches the existing month groups, including padded legacy dates', () => {
  const groups = groupByMonth(invoices);
  for (const [year, month] of [[2026, 10], [2026, 11], [2026, 1]]) {
    const [from, to] = monthBounds(year, month);
    const summary = summarizePeriod({ invoices }, from, to);
    const expected = summarizeInvoices(groups.get(year * 12 + month) || []);
    for (const key of ['total', 'paid', 'tip', 'outstanding', 'collected', 'count']) {
      assert.equal(summary[key], expected[key], `${from} ${key}`);
    }
  }
  assert.deepEqual(monthBounds(2028, 1), ['2028-02-01', '2028-02-29']);
  assert.equal(invoiceDay(invoices[3]), '2026-02-05');
  assert.equal(invoiceDay(invoices[5]), '');
});

test('the twelve months plus undated invoices account for every invoice of the year', () => {
  const months = Array.from({ length: 12 }, (_, m) => summarizePeriod({ invoices }, ...monthBounds(2026, m)));
  const year = summarizePeriod({ invoices }, '2026-01-01', '2026-12-31');
  assert.equal(months.reduce((s, m) => s + m.total, 0), year.total);
  const undated = invoices.filter(i => !invoiceDay(i));
  assert.equal(year.count + undated.length, invoices.length);
});

test('bookings count visit days inside the period, skip cancelled and keep tentative apart', () => {
  const bookings = [
    { id: 'range', clientId: 'c1', status: 'done', startDate: '2026-11-29', endDate: '2026-12-02', service: 'Twice a day (2x)|450' },
    { id: 'gaps', clientId: 'c2', status: 'pending', daySchedule: [
      { date: '2026-12-05', service: 'Basic Visit|200' },
      { date: '2026-12-05', service: 'Basic Visit|200' },
      { date: '2026-12-09', service: 'Overnight stay|900' },
      { date: '2027-01-02', service: 'Basic Visit|200' },
    ] },
    { id: 'legacy', clientName: ' Ate Maria ', status: 'active', date: '2026-12-7', service: 'Basic Visit|200' },
    { id: 'hold', clientId: 'c3', status: 'tentative', startDate: '2026-12-20', endDate: '2026-12-21', service: 'Basic Visit|200' },
    { id: 'x', clientId: 'c4', status: 'cancelled', startDate: '2026-12-10', service: 'Basic Visit|200' },
    { id: 'none', clientId: 'c5', status: 'pending' },
  ];
  const s = summarizePeriod({ bookings }, ...monthBounds(2026, 11));
  assert.equal(s.bookings, 3);
  assert.equal(s.tentative, 1);
  assert.equal(s.clients, 3);
  assert.equal(s.visitDays, 2 + 2 + 1);
  assert.equal(s.visits, 4 + 1 + 1);
  assert.equal(s.uncounted, 1);
  assert.deepEqual(s.services, [
    { name: 'Basic Visit', count: 2 }, { name: 'Twice a day (2x)', count: 2 }, { name: 'Overnight stay', count: 1 },
  ]);
  const nov = summarizePeriod({ bookings }, ...monthBounds(2026, 10));
  assert.equal(nov.visitDays, 2);
  assert.equal(nov.bookings, 1);
});
