import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// invoiceLogic.js uses Vite-style imports without ".js". Resolve those the same
// way Vite does, for this test only, so the app code stays untouched.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !/^\.\.?\//.test(specifier)
        || /\.[cm]?jsx?$/.test(specifier)) throw error;
      return next(specifier + '.js', context);
    }
  },
});

const {
  EXTRA_PET_RATE, calcDaySubtotal, calcDayDiscount, calcDayTotal, calcLine, applyDiscount, newLineItem,
} = await import('./calculations.js');
const {
  applyDiscountAcrossLines, buildDateNote, buildMergedDateNote, groupImportedLineItems, buildSingleDayInvoiceLines,
  importBookingLines,
} = await import('./invoiceLogic.js');
const { getInvoiceBalance, getUnpaidInvoices, getUnpaidInvoiceTotal } = await import('./dashboardLogic.js');
const { summarizeInvoices, clientBalances } = await import('./earnings.js');
const { getDayDiscountTotal, hasPerDayDiscounts } = await import('./scheduleLogic.js');

// ── Helpers that mirror the screens ───────────────────────────────────────────
// InvoiceView: grand total = sum of calcLine(...).finalAmount, balance never negative.
const invoiceTotals = (lines, paid = 0) => {
  const calcs = lines.map(calcLine);
  const grand = calcs.reduce((s, c) => s + c.finalAmount, 0);
  const full = calcs.reduce((s, c) => s + c.baseAmount, 0);
  return { grand, full, balance: Math.max(0, grand - Number(paid || 0)) };
};
// InvoiceView.importFromBooking for a booking with a daySchedule.
const importDays = days => groupImportedLineItems(days.flatMap(buildSingleDayInvoiceLines));
// ScheduleView.handleSave total for per-day discounts (or none).
const bookingTotal = days => days.reduce((s, d) => s + calcDayTotal(d), 0);

const day = (date, fields = {}) => ({
  date, service: 'Twice-a-day Visit|500', extraPets: 0, specialNeeds: 0, distance: 0, extraVisit: 0, ...fields,
});

// ── Daily prices ──────────────────────────────────────────────────────────────

test('day subtotal adds the service price, ₱50 per extra pet and every fee', () => {
  assert.equal(EXTRA_PET_RATE, 50);
  assert.equal(calcDaySubtotal(day('2026-12-18')), 500);
  assert.equal(calcDaySubtotal(day('2026-12-18', { extraPets: 1 })), 550);
  assert.equal(calcDaySubtotal(day('2026-12-18', { extraPets: 3 })), 650);
  assert.equal(calcDaySubtotal(day('2026-12-18', {
    extraPets: 2, specialNeeds: 150, distance: 80, extraVisit: 250,
  })), 500 + 100 + 150 + 80 + 250);
});

test('day subtotal accepts older records with numeric strings or missing fields', () => {
  assert.equal(calcDaySubtotal({ service: 'Overnight|1200', extraPets: '2', distance: '50' }), 1350);
  assert.equal(calcDaySubtotal({ service: 'Old service with no price' }), 0);
  assert.equal(calcDaySubtotal({}), 0);
  assert.equal(calcDaySubtotal({ service: 'Drop-in|350.50' }), 350.5);
});

// ── Per-component and legacy discounts ────────────────────────────────────────

test('per-component discounts add up and never exceed the day subtotal', () => {
  const d = day('2026-12-18', {
    extraPets: 2, distance: 100,
    discounts: { service: { amount: 50, label: 'Loyal' }, extraPets: { amount: 20 }, distance: { amount: 0 } },
  });
  assert.equal(calcDayDiscount(d), 70);
  assert.equal(calcDayTotal(d), 500 + 100 + 100 - 70);
  assert.equal(calcDayDiscount({ ...d, discounts: { service: { amount: 5000 } } }), 700);
  assert.equal(calcDayTotal({ ...d, discounts: { service: { amount: 5000 } } }), 0);
  assert.equal(calcDayDiscount({ ...d, discounts: { service: { amount: -40 } } }), 0);
  assert.equal(calcDayDiscount({ ...d, discounts: { service: null, distance: { amount: '30' } } }), 30);
});

test('legacy single day discount still applies when there is no discounts object', () => {
  assert.equal(calcDayDiscount(day('2026-12-18', { dayDiscount: 100 })), 100);
  assert.equal(calcDayTotal(day('2026-12-18', { dayDiscount: 100 })), 400);
  assert.equal(calcDayTotal(day('2026-12-18', { dayDiscount: 900 })), 0);
  assert.equal(calcDayDiscount(day('2026-12-18', { dayDiscount: -5 })), 0);
  // The newer discounts object wins over the old field.
  assert.equal(calcDayDiscount(day('2026-12-18', { dayDiscount: 100, discounts: { service: { amount: 25 } } })), 25);
});

test('schedule detects per-day discounts across every day', () => {
  const days = [day('2026-12-18'), day('2026-12-19', { discounts: { service: { amount: 40 } } }),
    day('2026-12-20', { dayDiscount: 10 })];
  assert.equal(getDayDiscountTotal(days), 50);
  assert.equal(hasPerDayDiscounts(days), true);
  assert.equal(hasPerDayDiscounts([day('2026-12-18')]), false);
  assert.equal(hasPerDayDiscounts(), false);
});

test('booking-level discount modes never go below zero', () => {
  assert.equal(applyDiscount(3000, 3, { mode: 'none', value: 100 }), 3000);
  assert.equal(applyDiscount(3000, 3, undefined), 3000);
  assert.equal(applyDiscount(3000, 3, { mode: 'rate_flat', value: 100 }), 2700);
  assert.equal(applyDiscount(3000, 3, { mode: 'total_flat', value: 100 }), 2900);
  assert.equal(applyDiscount(3000, 3, { mode: 'rate_percent', value: 10 }), 2700);
  assert.equal(applyDiscount(3000, 3, { mode: 'total_percent', value: 150 }), 0);
  assert.equal(applyDiscount(300, 3, { mode: 'rate_flat', value: 500 }), 0);
  assert.equal(applyDiscount(300, 0, { mode: 'rate_flat', value: 50 }), 250);
  assert.equal(applyDiscount(300, 1, { mode: 'total_flat', value: '75' }), 225);
});

// ── Invoice lines ─────────────────────────────────────────────────────────────

test('invoice line multiplies rate by days and applies each discount mode', () => {
  const line = { ...newLineItem(), customName: 'Visit', customRate: '500', days: 3 };
  assert.deepEqual(calcLine(line), { rate: 500, baseAmount: 1500, discountAmount: 0, finalAmount: 1500, displayRate: 500 });
  assert.equal(calcLine({ ...line, discountMode: 'rate_flat', discountValue: 100 }).finalAmount, 1200);
  assert.equal(calcLine({ ...line, discountMode: 'rate_flat', discountValue: 900 }).finalAmount, 0);
  assert.equal(calcLine({ ...line, discountMode: 'total_flat', discountValue: 100 }).finalAmount, 1400);
  assert.equal(calcLine({ ...line, discountMode: 'total_flat', discountValue: 9000 }).finalAmount, 0);
  assert.equal(calcLine({ ...line, discountMode: 'rate_percent', discountValue: 10 }).finalAmount, 1350);
  assert.equal(calcLine({ ...line, discountMode: 'total_percent', discountValue: 250 }).finalAmount, 0);
  const odd = calcLine({ ...line, discountMode: 'total_flat', discountValue: 100 });
  assert.equal(odd.discountAmount, 100);
  assert.equal(odd.displayRate, 1400 / 3);
});

test('invoice line treats missing rate or days safely', () => {
  assert.equal(calcLine({ customRate: '', days: 4 }).finalAmount, 0);
  assert.equal(calcLine({ customRate: null, days: 4 }).finalAmount, 0);
  assert.equal(calcLine({ customRate: '350', days: 0 }).finalAmount, 350);
  assert.equal(calcLine({ customRate: '350', days: '' }).finalAmount, 350);
  assert.equal(calcLine({ customRate: '350', days: '2' }).finalAmount, 700);
});

test('errand lines bill the errand amount and ignore rate, days and discounts', () => {
  const errand = {
    ...newLineItem(), customName: 'Pet food run', isErrand: true, amount: 845.5,
    customRate: '999', days: 4, discountMode: 'total_flat', discountValue: 100,
  };
  assert.deepEqual(calcLine(errand), {
    rate: '', baseAmount: 845.5, discountAmount: 0, finalAmount: 845.5, displayRate: '',
  });
  assert.equal(calcLine({ isErrand: true }).finalAmount, 0);
  // Older saved invoices recognised errands by name only.
  assert.equal(calcLine({ customName: 'Errands / Pabili', amount: 300 }).finalAmount, 300);
  const lines = [{ customName: 'Visit', customRate: '500', days: 2 }, errand];
  assert.deepEqual(invoiceTotals(lines, 1000), { grand: 1845.5, full: 1845.5, balance: 845.5 });
});

test('booking day becomes one invoice line per charge with its own discount', () => {
  const lines = buildSingleDayInvoiceLines(day('2026-12-18', {
    extraPets: 2, specialNeeds: 150, specialNeedsNote: 'insulin', distance: 80, extraVisit: 250,
    discounts: { service: { amount: 50, label: 'Loyal' }, distance: { amount: 80, label: 'Nearby' } },
  }));
  assert.deepEqual(lines.map(l => [l._itemType, l.customName, l.customRate, l.discountMode, l.discountValue]), [
    ['service', 'Twice-a-day Visit', '500', 'total_flat', 50],
    ['extraPets', 'Additional +2 Pets', '100', 'none', 0],
    ['specialNeeds', 'Special Needs', '150', 'none', 0],
    ['distance', 'Distance Charge', '80', 'total_flat', 80],
    ['extraVisit', 'Extra Visit', '250', 'none', 0],
  ]);
  assert.equal(lines[0].discountLabel, 'Loyal');
  assert.equal(lines[1].subtitle, "(₱50/add'l pet = ₱100)");
  assert.equal(lines[2].subtitle, '(insulin)');
  assert.ok(lines.every(l => l.note === '(December 18)' && l.days === 1));
  assert.equal(buildSingleDayInvoiceLines(day('2026-12-18', { extraPets: 1 }))[1].customName, 'Additional +1 Pet');
});

test('legacy day discount is spread across lines in order without exceeding any line', () => {
  const lines = buildSingleDayInvoiceLines(day('2026-12-18', {
    extraPets: 1, distance: 100, dayDiscount: 580, dayDiscountNote: 'Promo',
  }));
  assert.deepEqual(lines.map(l => [l.discountMode, l.discountValue, l.discountLabel]), [
    ['total_flat', 500, 'Promo'], ['total_flat', 50, 'Promo'], ['total_flat', 30, 'Promo'],
  ]);
  assert.equal(invoiceTotals(lines).grand, 650 - 580);
  const spread = applyDiscountAcrossLines([{ customRate: '0', days: 1 }, { customRate: '100', days: 2 }], 50);
  assert.equal(spread[0].discountMode, undefined);
  assert.deepEqual([spread[1].discountValue, spread[1].discountLabel], [50, 'Discount']);
});

// ── Merging lines ─────────────────────────────────────────────────────────────

test('identical days merge into one line with the day count and compact dates', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05'].map(d => day(d, { extraPets: 1 }));
  const lines = importDays(days);
  assert.deepEqual(lines.map(l => [l.customName, l.customRate, l.days, l.note]), [
    ['Twice-a-day Visit', '500', 4, '(December 1-3, 5)'],
    ['Additional +1 Pet', '50', 4, '(December 1-3, 5)'],
  ]);
  assert.ok(lines.every(l => !('_sourceDates' in l)));
  assert.equal(invoiceTotals(lines).grand, 4 * 550);
});

test('merged dates span months and years and skip duplicates', () => {
  assert.equal(buildMergedDateNote(['2027-01-01', '2026-12-30', '2026-12-31', '2026-12-31']),
    '(December 30-31 / January 1)');
  assert.equal(buildMergedDateNote(['2026-12-18']), '(December 18)');
  assert.equal(buildMergedDateNote([]), '');
  assert.equal(buildMergedDateNote(undefined), '');
  assert.equal(buildDateNote(['2026-12-01', '2026-12-04']), '(December 1 - December 4)');
  assert.equal(buildDateNote([]), '');
});

test('days with different prices or discounts stay on separate lines', () => {
  const lines = importDays([
    day('2026-12-01'),
    day('2026-12-02', { service: 'Overnight|1200' }),
    day('2026-12-03', { discounts: { service: { amount: 100, label: 'Promo' } } }),
    day('2026-12-04', { discounts: { service: { amount: 100, label: 'Promo' } } }),
    day('2026-12-05'),
  ]);
  assert.deepEqual(lines.map(l => [l.customName, l.days, l.discountMode, l.discountValue, l.note]), [
    ['Twice-a-day Visit', 2, 'none', 0, '(December 1, 5)'],
    ['Overnight', 1, 'none', 0, '(December 2)'],
    ['Twice-a-day Visit', 2, 'total_flat', 200, '(December 3-4)'],
  ]);
  assert.equal(invoiceTotals(lines).grand, 500 * 4 + 1200 - 200);
});

test('invoice imported from a booking matches the booking total', () => {
  const bookings = [
    // Plain stay, every charge type.
    ['2026-12-01', '2026-12-02', '2026-12-03'].map(d => day(d, { extraPets: 2, specialNeeds: 100, distance: 60 })),
    // Mixed services with per-component discounts on some days.
    [day('2026-12-10', { service: 'Overnight|1200', extraPets: 1, discounts: { service: { amount: 200 }, extraPets: { amount: 50 } } }),
      day('2026-12-11', { extraVisit: 250, discounts: { extraVisit: { amount: 50, label: 'Holiday' } } }),
      day('2026-12-12', { distance: 100, discounts: { distance: { amount: 100 } } }),
      day('2026-12-13')],
    // Older bookings with a single day discount.
    [day('2025-03-01', { extraPets: 1, dayDiscount: 75 }), day('2025-03-02', { extraPets: 1, dayDiscount: 75 }),
      day('2025-03-03', { extraPets: 1 })],
    // Crosses the new year.
    ['2026-12-30', '2026-12-31', '2027-01-01'].map(d => day(d, { discounts: { service: { amount: 100 } } })),
  ];
  for (const days of bookings) {
    assert.equal(invoiceTotals(importDays(days)).grand, bookingTotal(days));
    assert.equal(invoiceTotals(importDays(days)).full, days.reduce((s, d) => s + calcDaySubtotal(d), 0));
  }
});

// Bugs found by these tests, fixed in the Phase 8.1 fixes.

test('fixed: "apply to all" discount on days without that charge', () => {
  // The sitter sets ₱50 off extra pets on day 1 and taps "→all". Day 2 has no extra pets.
  const days = [day('2026-12-01', { extraPets: 1, discounts: { extraPets: { amount: 50 } } }),
    day('2026-12-02', { discounts: { extraPets: { amount: 50 } } })];
  assert.equal(invoiceTotals(importDays(days)).grand, bookingTotal(days));
});

test('fixed: a discount larger than its own charge', () => {
  const days = [day('2026-12-01', { distance: 100, discounts: { service: { amount: 600 } } })];
  assert.equal(invoiceTotals(importDays(days)).grand, bookingTotal(days));
});

test('fixed: older booking-wide discount on an invoice import', () => {
  // The booking takes the discount off the whole booking; the import now spreads
  // it so the invoice matches the stored booking total.
  const days = [day('2026-12-01'), day('2026-12-02', { service: 'Overnight|1200' }), day('2026-12-03')];
  const discount = { mode: 'rate_flat', value: 100, appliesTo: 'service' };
  const gross = days.reduce((s, d) => s + calcDaySubtotal(d), 0);
  const total = applyDiscount(gross, days.length, discount);
  const lines = importBookingLines({ daySchedule: days, discount, total });
  assert.equal(invoiceTotals(lines).grand, total);
});

test('fixed: a typed line whose name contains "errand"', () => {
  const line = { ...newLineItem(), customName: 'Pet food errand', customRate: '300', days: 2 };
  assert.equal(calcLine(line).finalAmount, 600);
});

// ── Balances with and without tips ────────────────────────────────────────────

test('balance is total minus paid, never negative, and tips never reduce it', () => {
  assert.equal(getInvoiceBalance({ total: 1500, paid: 500 }), 1000);
  assert.equal(getInvoiceBalance({ total: 1500, paid: 500, tip: 2000 }), 1000);
  assert.equal(getInvoiceBalance({ total: 1500, paid: 1800 }), 0);
  assert.equal(getInvoiceBalance({ total: '1500', paid: '1499.5' }), 0.5);
  assert.equal(getInvoiceBalance({ total: 1500 }), 1500);
  assert.equal(getInvoiceBalance(null), 0);
  const invoices = [{ id: 'a', total: 1000, paid: 1000, tip: 200 }, { id: 'b', total: 800, paid: 300 },
    { id: 'c', total: '450' }, { id: 'd', total: 500, paid: 900 }];
  assert.deepEqual(getUnpaidInvoices(invoices).map(i => i.id), ['b', 'c']);
  assert.equal(getUnpaidInvoiceTotal(invoices), 950);
  assert.equal(getUnpaidInvoiceTotal(), 0);
});

test('earnings keep tips separate from payments and count every invoice', () => {
  const invoices = [
    { total: 1000, paid: 1000, tip: 200 },
    { total: 800, paid: 300 },
    { total: '450', paid: '0', tip: '50' },
    { total: 500, paid: 900 },
    { total: 'bad', paid: null },
    {},
  ];
  assert.deepEqual(summarizeInvoices(invoices), {
    total: 2750, paid: 2200, tip: 250, outstanding: 950, collected: 2450, count: 6,
  });
  assert.deepEqual(summarizeInvoices([]), { total: 0, paid: 0, tip: 0, outstanding: 0, collected: 0, count: 0 });
});

test('client balances include invoices by ID and older ones by name', () => {
  const [pat, sam] = clientBalances(
    [{ id: 'p', name: 'Pat' }, { id: 's', name: 'Sam' }],
    [{ clientId: 'p', total: 1000, paid: 400, tip: 100 }, { toName: ' pat ', total: 300 },
      { clientId: 's', total: 200, paid: 200 }, { toName: 'Nobody', total: 999 }],
  );
  assert.deepEqual([pat.total, pat.paid, pat.tip, pat.outstanding, pat.count], [1300, 400, 100, 900, 2]);
  assert.deepEqual([sam.outstanding, sam.count], [0, 1]);
});
