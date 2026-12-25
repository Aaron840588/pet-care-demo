import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMergedDateNote, buildSingleDayInvoiceLines, groupImportedLineItems } from './invoiceLogic.js';
import { billingChoices, filterChoices } from './billingLookup.js';
import { groupByMonth, summarizeInvoices } from './earnings.js';
import { invoiceDay, summarizePeriod } from './periodSummary.js';
import { serviceTotals } from './yearReview.js';
import { statements } from './paymentInbox.js';
import { monthSummaryText } from './monthlySummary.js';

test('buildMergedDateNote normalizes and deduplicates ISO timestamps', () => {
  assert.equal(buildMergedDateNote(['2026-12-18T09:30:00Z']), '(December 18)');
  assert.equal(
    buildMergedDateNote(['2026-12-30T17:00:00Z', '2026-12-30', '2026-12-31T00:00:00.000Z', '2027-01-01T12:00:00Z']),
    '(December 30-31 / January 1)',
  );
  assert.equal(buildMergedDateNote(['invalid', '2026-04-09T08:00:00+08:00']), '(April 9)');
});

test('groupImportedLineItems rounds summed discountValue to centavos and separates distinct specialNeedsNote subtitles', () => {
  const grouped = groupImportedLineItems([
    {
      customName: 'Basic Visit',
      subtitle: '(up to 2 pets)',
      customRate: '200',
      days: 1,
      discountMode: 'total_flat',
      discountValue: 0.1,
      discountLabel: 'Promo',
      _itemType: 'service',
      _sourceDates: ['2026-12-01'],
    },
    {
      customName: 'Basic Visit',
      subtitle: '(up to 2 pets)',
      customRate: '200',
      days: 1,
      discountMode: 'total_flat',
      discountValue: 0.1,
      discountLabel: 'Promo',
      _itemType: 'service',
      _sourceDates: ['2026-12-02'],
    },
    {
      customName: 'Basic Visit',
      subtitle: '(up to 2 pets)',
      customRate: '200',
      days: 1,
      discountMode: 'total_flat',
      discountValue: 0.1,
      discountLabel: 'Promo',
      _itemType: 'service',
      _sourceDates: ['2026-12-03'],
    },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].discountValue, 0.3);
  assert.equal(grouped[0].days, 3);

  const snLines = [
    ...buildSingleDayInvoiceLines({ date: '2026-12-01', service: 'Basic Visit|200', specialNeeds: 100, specialNeedsNote: 'Insulin AM' }),
    ...buildSingleDayInvoiceLines({ date: '2026-12-02', service: 'Basic Visit|200', specialNeeds: 100, specialNeedsNote: 'Oral meds PM' }),
  ];
  const snGrouped = groupImportedLineItems(snLines).filter(l => l._itemType === 'specialNeeds');
  assert.equal(snGrouped.length, 2);
  assert.deepEqual(
    snGrouped.map(l => [l.subtitle, l.days, l.note]),
    [
      ['(Insulin AM)', 1, '(December 1)'],
      ['(Oral meds PM)', 1, '(December 2)'],
    ],
  );
});

test('billingChoices and filterChoices handle ISO dates, non-numeric TBD totals, centavo formatting, and client.phone', () => {
  const clients = [
    { id: 'c1', name: 'Ate Maria', phone: '0917-555-0199', pets: ['Buster'] },
  ];
  const bookings = [
    { id: 'b1', clientId: 'c1', status: 'pending', startDate: '2026-12-20T09:00:00Z', endDate: '2026-12-22T09:00:00Z', total: 'TBD' },
    { id: 'b2', clientId: 'c1', status: 'done', daySchedule: [{ date: '2026-12-25T08:00:00+08:00', service: 'Play & Visit|250.5' }], total: 250.5 },
    { id: 'b3', clientId: 'c1', status: 'done', date: '2026-12-26', total: '' },
  ];
  const { bookings: rows } = billingChoices(clients, bookings, []);
  const b1 = rows.find(r => r.id === 'b1');
  const b2 = rows.find(r => r.id === 'b2');
  const b3 = rows.find(r => r.id === 'b3');
  assert.match(b1.detail, /Check rate/);
  assert.doesNotMatch(b1.detail, /NaN/);
  assert.match(b2.detail, /₱250\.50/);
  assert.match(b3.detail, /Check rate/);

  assert.equal(filterChoices(rows, '0917-555-0199', '').length, 3);
  assert.deepEqual(filterChoices(rows, '', '2026-12-21T15:00:00Z').map(r => r.id), ['b1']);
  assert.deepEqual(filterChoices(rows, '', '2026-12-25').map(r => r.id), ['b2']);
  assert.equal(filterChoices(rows, '', 'not-a-date').length, 0);
});

test('summarizeInvoices rounds outputs to centavos and groupByMonth trims dateSaved', () => {
  const invoices = [
    { id: '1', dateSaved: '  2026-12-05  ', total: 100.1, paid: 50.05, tip: 0.1 },
    { id: '2', dateSaved: '2026-12-06T08:00:00Z', total: 200.2, paid: 100.1, tip: 0.2 },
    { id: '3', dateSaved: ' 2026-11-15 ', total: 0.3, paid: 0.1, tip: 0 },
  ];
  assert.deepEqual(summarizeInvoices(invoices), {
    total: 300.6,
    paid: 150.25,
    tip: 0.3,
    outstanding: 150.35,
    collected: 150.55,
    count: 3,
  });
  const groups = groupByMonth(invoices);
  assert.equal(groups.get(2026 * 12 + 11).length, 2);
  assert.equal(groups.get(2026 * 12 + 10).length, 1);
  assert.equal(groups.get(-1), undefined);
});

test('periodSummary trims invoice dateSaved and handles capitalized/spaced booking status', () => {
  const invoices = [
    { dateSaved: ' 2026-12-10 ', total: 500, paid: 500 },
    { dateSaved: '  2026-12-11T10:00:00Z ', total: 250, paid: 100 },
  ];
  assert.equal(invoiceDay(invoices[0]), '2026-12-10');
  assert.equal(invoiceDay(invoices[1]), '2026-12-11');

  const bookings = [
    { clientId: 'c1', status: '  Cancelled ', startDate: '2026-12-05', service: 'Basic Visit|200' },
    { clientId: 'c2', status: 'CANCELED', startDate: '2026-12-06', service: 'Basic Visit|200' },
    { clientId: 'c3', status: ' Tentative ', startDate: '2026-12-07', service: 'Basic Visit|200' },
    { clientId: 'c4', status: 'Done', startDate: '2026-12-08', service: 'Basic Visit|200' },
  ];
  const summary = summarizePeriod({ invoices, bookings }, '2026-12-01', '2026-12-31');
  assert.equal(summary.count, 2);
  assert.equal(summary.total, 750);
  assert.equal(summary.bookings, 1);
  assert.equal(summary.tentative, 1);
  assert.equal(summary.visitDays, 1);
});

test('yearReview uses isSavedErrandLine so flagged manual lines containing errand keep days and service name', () => {
  const rows = serviceTotals([
    {
      total: 800.3,
      lineItems: [
        { customName: 'Errand run', isErrand: false, customRate: '150', days: 2 },
        { customName: 'Errand: meds', isErrand: true, amount: 200.1 },
        { customName: 'Pet food errand', amount: 300.2 }, // legacy unflagged errand
      ],
    },
  ]);
  assert.deepEqual(rows, [
    { name: 'Errands & Pabili', amount: 500.3, days: 0 },
    { name: 'Errand run', amount: 300, days: 2 },
  ]);
});

test('paymentInbox statements comparator is strictly antisymmetric with Undated last', () => {
  const rows = [
    { id: 'u1', dateSaved: '', total: 100 },
    { id: 'a1', dateSaved: '2026-10-01', total: 200 },
    { id: 'b1', dateSaved: '2026-12-01', total: 300 },
    { id: 'u2', dateSaved: 'invalid', total: 50 },
    { id: 'c1', dateSaved: '2026-11-15', total: 400 },
  ];
  const forward = statements(rows).map(s => s.month);
  const reverse = statements([...rows].reverse()).map(s => s.month);
  assert.deepEqual(forward, ['2026-12', '2026-11', '2026-10', 'Undated']);
  assert.deepEqual(reverse, ['2026-12', '2026-11', '2026-10', 'Undated']);
});

test('monthlySummary uses shared peso() formatting for centavos and invalid/negative-zero amounts', () => {
  const text = monthSummaryText(
    'Dec 2026',
    { total: 1250.5, count: 1, collected: 1000.5, tip: -0, outstanding: Number.NaN, bookings: 1, visitDays: 1, clients: 1, services: [] },
    'Nov 2026',
    null,
  );
  assert.match(text, /Invoiced: ₱1,250\.50 \(1 invoice\)/);
  assert.match(text, /Collected: ₱1,000\.50$/m);
  assert.match(text, /Still to collect: ₱0$/m);
  assert.doesNotMatch(text, /NaN|-0/);
});
