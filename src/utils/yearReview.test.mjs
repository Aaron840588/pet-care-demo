import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultReviewYear, reviewYear, reviewYears, serviceTotals, visitDates } from './yearReview.js';
import { summarizeInvoices } from './earnings.js';

const clients = [
  { id: 'c1', name: 'Ate Maria', pets: [{ name: 'Buster' }, { name: 'Luna' }] },
  { id: 'c2', name: 'John Doe', pets: ['Fluffy'] },
  { id: 'c3', name: 'No Visits', pets: [{ name: 'Ghost' }] },
];
const line = (customName, customRate, days, extra = {}) => ({ customName, customRate: String(customRate), days, discountMode: 'none', discountValue: 0, ...extra });

test('totals include every invoice of the year, by month, with tips and partial payments', () => {
  const invoices = [
    { id: 'a', clientId: 'c1', toName: 'Ate Maria', dateSaved: '2026-01-05', total: 1000, paid: 1000, tip: 100,
      lineItems: [line('Basic Visit', 200, 5)] },
    { id: 'b', clientId: 'c2', toName: 'John Doe', dateSaved: '2026-12-1', total: '500', paid: '200', tip: 0,
      lineItems: [line('Play & Visit', 250, 2)] },
    { id: 'c', clientId: 'c1', toName: 'Ate Maria', dateSaved: '2025-12-31', total: 999, paid: 0 },
    { id: 'd', toName: 'Walk-in', pets: 'Mochi & Kiko', dateSaved: '2026-06-15T09:00:00', total: 300, paid: 300 },
    { id: 'e', toName: 'Undated', total: 50, paid: 0 },
  ];
  const r = reviewYear({ invoices, bookings: [], clients }, 2026);
  assert.equal(r.count, 3);
  assert.equal(r.total, 1800);
  assert.equal(r.paid, 1500);
  assert.equal(r.tip, 100);
  assert.equal(r.collected, 1600);
  assert.equal(r.outstanding, 300);
  assert.equal(r.undated, 1);
  assert.equal(r.months[0].collected, 1100);
  assert.equal(r.months[5].total, 300);
  assert.equal(r.months[11].outstanding, 300);
  assert.equal(r.bestMonth, 0);
  // The 12 months always add up to the year.
  assert.equal(r.months.reduce((s, m) => s + m.total, 0), r.total);
  assert.deepEqual(r.topClients.map(c => c.name), ['Ate Maria', 'John Doe']);
  assert.equal(r.topClients[0].total, 1000);
  assert.deepEqual(r.pets, ['Buster', 'Fluffy', 'Kiko', 'Luna', 'Mochi']);
  assert.equal(r.clientsServed, 3);
});

test('handles more than 500 invoices and bookings without truncation', () => {
  const invoices = Array.from({ length: 1200 }, (_, i) => ({
    id: 'i' + i, clientId: 'c1', dateSaved: `2026-${String(i % 12 + 1).padStart(2, '0')}-10`, total: 200, paid: 150, tip: 10,
  }));
  const bookings = Array.from({ length: 900 }, (_, i) => ({
    id: 'b' + i, clientId: 'c2', status: 'done', startDate: '2026-03-01', endDate: '2026-03-02',
  }));
  const r = reviewYear({ invoices, bookings, clients }, 2026);
  assert.deepEqual(summarizeInvoices(invoices), { total: 240000, paid: 180000, tip: 12000, outstanding: 60000, collected: 192000, count: 1200 });
  assert.equal(r.total, 240000);
  assert.equal(r.collected, 192000);
  assert.equal(r.count, 1200);
  assert.equal(r.bookings, 900);
  assert.equal(r.visitDays, 1800);
});

test('visits skip cancelled and tentative bookings and clip stays to the year', () => {
  const bookings = [
    { id: '1', clientId: 'c1', status: 'done', startDate: '2025-12-30', endDate: '2026-01-02' },
    { id: '2', clientId: 'c2', status: 'cancelled', startDate: '2026-05-01', endDate: '2026-05-03' },
    { id: '3', clientId: 'c2', status: 'tentative', startDate: '2026-05-01', endDate: '2026-05-03' },
    { id: '4', clientId: 'c2', status: 'pending', daySchedule: [{ date: '2026-12-31' }, { date: '2027-01-01' }, { date: '2026-12-31' }] },
    { id: '5', clientName: 'Legacy', date: '2026-7-4' },
    { id: '6', clientId: 'c1', status: 'active', startDate: '2026-01-01', endDate: '2026-12-31' },
  ];
  const r = reviewYear({ invoices: [], bookings, clients }, 2026);
  assert.equal(r.bookings, 4);
  assert.equal(r.visitDays, 2 + 1 + 1 + 365);
  assert.equal(r.clientsServed, 3);
  assert.deepEqual(r.pets, ['Buster', 'Fluffy', 'Luna']);
  assert.deepEqual(visitDates(bookings[0], 2025), ['2025-12-30', '2025-12-31']);
  assert.equal(r.total, 0);
  assert.equal(r.bestMonth, null);
});

test('services group invoice lines, extra pets and errands', () => {
  const rows = serviceTotals([
    { total: 900, lineItems: [line('Basic Visit', 200, 3), line('Additional +1 Pet', 50, 3), line('Basic Visit', 200, 1, { discountMode: 'total_flat', discountValue: 50 })] },
    { total: 400, lineItems: [{ customName: 'Errand: cat food', isErrand: true, amount: 400 }] },
    { total: 250, baseServiceName: 'Play & Visit, Extra Visit' },
  ]);
  assert.deepEqual(rows, [
    { name: 'Basic Visit', amount: 750, days: 4 },
    { name: 'Errands & Pabili', amount: 400, days: 0 },
    { name: 'Play & Visit', amount: 250, days: 0 },
    { name: 'Extra pets', amount: 150, days: 3 },
  ]);
});

test('default year looks back during January and lists years with records', () => {
  assert.equal(defaultReviewYear(new Date(2026, 11, 18)), 2026);
  assert.equal(defaultReviewYear(new Date(2027, 0, 3)), 2026);
  assert.deepEqual(reviewYears({ invoices: [{ dateSaved: '2024-02-02' }], bookings: [{ startDate: '2025-1-9' }] }, new Date(2026, 11, 18)),
    [2026, 2025, 2024]);
});

test('booked services show visit days and billed amounts; legacy names match unique profiles', () => {
  const bookings = [
    { id: 'x', clientId: 'c1', status: 'done', startDate: '2026-02-01', endDate: '2026-02-03', service: 'Basic Visit|200' },
    { id: 'y', clientName: 'john doe', status: 'done', date: '2026-02-05', service: 'Play & Visit|250' },
  ];
  const invoices = [
    { id: 'i', toName: 'Ate Maria', pets: 'Buster', dateSaved: '2026-02-04', total: 600, paid: 600, lineItems: [line('Basic Visit', 200, 3)] },
  ];
  const r = reviewYear({ invoices, bookings, clients }, 2026);
  assert.deepEqual(r.services, [
    { name: 'Basic Visit', days: 3, amount: 600 },
    { name: 'Play & Visit', days: 1, amount: null },
  ]);
  assert.equal(r.clientsServed, 2);
  assert.deepEqual(r.pets, ['Buster', 'Fluffy', 'Luna']);
  // Years with invoices only fall back to invoice lines.
  assert.deepEqual(reviewYear({ invoices, bookings: [], clients }, 2026).services, [{ name: 'Basic Visit', amount: 600, days: 3 }]);
});
