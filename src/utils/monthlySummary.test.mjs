import test from 'node:test';
import assert from 'node:assert/strict';
import { monthChange, monthSummaryText } from './monthlySummary.js';
import { monthBounds, summarizePeriod } from './periodSummary.js';

test('month summary text reports money, work and the change from last month', () => {
  const invoices = [
    { dateSaved: '2026-12-02', total: 1200, paid: 1000, tip: 100 },
    { dateSaved: '2026-12-15', total: 300, paid: 300 },
    { dateSaved: '2026-11-10', total: 1000, paid: 1000 },
  ];
  const bookings = [
    { clientId: 'c1', status: 'done', startDate: '2026-12-01', endDate: '2026-12-03', service: 'Basic Visit|200' },
    { clientName: 'Liza', status: 'tentative', startDate: '2026-12-28', service: 'Basic Visit|200' },
  ];
  const dec = summarizePeriod({ invoices, bookings }, ...monthBounds(2026, 11));
  const nov = summarizePeriod({ invoices, bookings }, ...monthBounds(2026, 10));
  assert.equal(monthChange(dec, nov), 50);
  assert.equal(monthChange(nov, { total: 0 }), null);
  const text = monthSummaryText('Dec 2026', dec, 'Nov 2026', nov);
  assert.match(text, /Invoiced: ₱1,500 \(2 invoices\)/);
  assert.match(text, /Collected: ₱1,400 \(incl\. ₱100 tips\)/);
  assert.match(text, /Still to collect: ₱200/);
  assert.match(text, /Bookings: 1 · Visit days: 3 · Clients: 1/);
  assert.match(text, /Top services: Basic Visit \(3 days\)/);
  assert.match(text, /To confirm: 1/);
  assert.match(text, /Compared with Nov 2026: invoiced up 50%/);
  assert.doesNotMatch(monthSummaryText('Nov 2026', nov, 'Oct 2026', null), /Compared/);
});
