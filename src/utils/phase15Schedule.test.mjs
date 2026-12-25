import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  normalizeDay,
  hasSkippedVisitDates,
  resizeVisitSchedule,
  getDayDiscountTotal,
  hasPerDayDiscounts,
} from './scheduleLogic.js';
import { calcDayDiscount } from './calculations.js';
import { generateICS } from './icsExport.js';
import { overlapWarnings } from './overlaps.js';
import { workload } from './workload.js';
import { monthlySchedule } from './monthlySchedule.js';
import { sortInvoiceImportBookings } from './bookingOrdering.mjs';

const ONCE = 'Basic Visit|200';
const TWICE = 'Twice-a-day Visit|350';

test('normalizeDay preserves legacy dayDiscount when discounts is absent', () => {
  const legacy = normalizeDay({ date: '2026-05-10', service: ONCE, dayDiscount: 75, dayDiscountNote: 'Promo' });
  assert.equal(legacy.discounts, null);
  assert.equal(legacy.dayDiscount, 75);
  assert.equal(legacy.dayDiscountNote, 'Promo');
  assert.equal(calcDayDiscount(legacy), 75);
  assert.equal(getDayDiscountTotal([legacy]), 75);
  assert.equal(hasPerDayDiscounts([legacy]), true);

  const zero = normalizeDay({ date: '2026-05-10', service: ONCE, dayDiscount: 0 });
  assert.equal(typeof zero.discounts, 'object');
  assert.notEqual(zero.discounts, null);
  assert.equal(calcDayDiscount(zero), 0);

  const modern = normalizeDay({
    date: '2026-05-10',
    service: ONCE,
    dayDiscount: 100,
    discounts: { service: { amount: 25, label: 'Loyal' } },
  });
  assert.equal(calcDayDiscount(modern), 25);
});

test('hasSkippedVisitDates uses true calendar span beyond 120 days and unique dates', () => {
  assert.equal(hasSkippedVisitDates([
    { date: '2026-01-01', service: ONCE },
    { date: '2026-06-01', service: ONCE },
  ]), true);

  // 120 visits spanning 121 calendar days (one skipped day beyond the old 120-day range cap)
  const startMs = Date.UTC(2026, 0, 1);
  const days = Array.from({ length: 120 }, (_, i) => {
    const offset = i === 119 ? 120 : i;
    const d = new Date(startMs + offset * 86400000);
    return { date: d.toISOString().slice(0, 10), service: ONCE };
  });
  assert.equal(hasSkippedVisitDates(days), true);

  // Duplicate date + skipped date: array length equals span (3), unique count is 2
  assert.equal(hasSkippedVisitDates([
    { date: '2026-12-20', service: ONCE },
    { date: '2026-12-20', service: ONCE },
    { date: '2026-12-22', service: ONCE },
  ]), true);
});

test('resizeVisitSchedule keeps all in-range days even when span exceeds 120 days', () => {
  const sparse = [
    { date: '2026-01-01', service: ONCE, specialNeedsNote: 'first' },
    { date: '2026-05-30', service: TWICE, specialNeedsNote: 'kept' },
  ];
  const extended = resizeVisitSchedule(sparse, '2026-01-01', '2026-05-31', { service: ONCE, extraPets: 1 });
  assert.deepEqual(extended.map(d => d.date), ['2026-01-01', '2026-05-30', '2026-05-31']);
  assert.equal(extended[1].specialNeedsNote, 'kept');
  assert.equal(extended[2].extraPets, 1);

  const startMs = Date.UTC(2026, 0, 1);
  const dense = Array.from({ length: 130 }, (_, i) => ({
    date: new Date(startMs + i * 86400000).toISOString().slice(0, 10),
    service: ONCE,
  }));
  const keptAll = resizeVisitSchedule(dense, '2026-01-01', '2026-05-15', { service: ONCE });
  assert.equal(keptAll.length, 130);
  assert.equal(keptAll[0].date, '2026-01-01');
  assert.equal(keptAll.at(-1).date, dense.at(-1).date);
});

test('generateICS handles ISO dates, optional per-visit times, legacy timeText, and CRLF notes', () => {
  const ics = generateICS({
    id: 'iso-1',
    clientName: 'Mia',
    service: TWICE,
    dateOnly: true,
    notes: 'Line 1\r\nLine 2\rLine 3\nLine 4',
    daySchedule: [
      {
        date: '2026-05-10T00:00:00.000Z',
        service: TWICE,
        visitTimes: ['08:00', '17:30'],
        visitEnds: ['09:00', ''],
      },
      {
        date: '2026-05-11T12:30:00.000Z',
        service: ONCE,
      },
    ],
  });

  assert.match(ics, /DTSTART;VALUE=DATE:20260510\r\nDTEND;VALUE=DATE:20260511/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260511\r\nDTEND;VALUE=DATE:20260512/);
  assert.match(ics, /Time: Visit 1 · 8:00 AM – 9:00 AM {4}Visit 2 · 5:30 PM/);
  assert.match(ics, /Notes: Line 1\\nLine 2\\nLine 3\\nLine 4/);
  assert.doesNotMatch(ics, /DT(START|END)[^\r]*T\d/);
  // No unescaped CR left inside any folded field value
  for (const line of ics.split('\r\n')) {
    assert.equal(line.includes('\r'), false);
    assert.equal(line.includes('\n'), false);
  }

  const legacy = generateICS({
    id: 'leg-1',
    clientName: 'Ben',
    service: ONCE,
    startDate: '2026-05-12T00:00:00.000Z',
    timeText: 'Morning',
  });
  assert.match(legacy, /DTSTART;VALUE=DATE:20260512\r\nDTEND;VALUE=DATE:20260513/);
  assert.match(legacy, /Time: Morning/);

  const dateOnlyRange = generateICS({
    id: 'do-1',
    clientName: 'Ben',
    service: ONCE,
    startDate: '2026-05-12',
    dateOnly: true,
    timeText: 'Morning',
  });
  assert.doesNotMatch(dateOnlyRange, /Time: Morning/);
});

test('overlapWarnings supports ISO dates in both edited schedule and existing bookings', () => {
  const existing = [{
    id: 'old',
    clientName: 'Sam',
    status: 'active',
    daySchedule: [
      { date: '2026-05-10T08:00:00.000Z', service: ONCE, visitTimes: ['08:00'] },
      { date: '2026-01-01T00:00:00.000Z', service: ONCE, visitTimes: ['08:00'] },
    ],
  }];
  const warnings = overlapWarnings(existing, [
    { date: '2026-05-10T00:00:00.000Z', service: ONCE, visitTimes: ['08:00'] },
  ]);
  assert.equal(warnings.size, 1);
  assert.ok(warnings.has('2026-05-10'));
  assert.match([...warnings.get('2026-05-10')][0], /Sam/);
});

test('workload computes true min/max bounds for unsorted dates and skips out-of-range bookings', () => {
  const bookings = [
    { id: 'range', clientName: 'Range', status: 'active', service: ONCE, startDate: '2026-12-12', endDate: '2026-12-16' },
    { id: 'explicit', clientName: 'Exp', status: 'active', daySchedule: [{ date: '2026-12-10', service: TWICE }] },
    { id: 'far', clientName: 'Far', status: 'active', daySchedule: [{ date: '2025-01-01', service: ONCE }] },
  ];
  const days = workload(bookings, ['2026-12-20', '2026-12-10', '2026-12-15'], '2026-12-01');
  assert.equal(days.get('2026-12-10').confirmed, 2);
  assert.equal(days.get('2026-12-15').confirmed, 1);
  assert.equal(days.get('2026-12-20').confirmed, 0);
});

test('monthlySchedule rejects duplicate+skipped and conflicting cross-month stays as continuous', () => {
  const dupSkipped = {
    id: 'ds',
    clientId: 'c1',
    clientName: 'Jo',
    status: 'pending',
    service: ONCE,
    startDate: '2026-12-30',
    endDate: '2027-01-02',
    daySchedule: [
      { date: '2026-12-30', service: ONCE },
      { date: '2026-12-30', service: ONCE },
      { date: '2026-12-31', service: ONCE },
      { date: '2027-01-02', service: ONCE },
    ],
  };
  assert.equal(monthlySchedule([dupSkipped], [], 2026, 11)[0].lines[0].range, '30–31');
  assert.equal(monthlySchedule([dupSkipped], [], 2027, 0)[0].lines[0].range, '2');

  const conflicting = {
    id: 'cf',
    clientId: 'c2',
    clientName: 'Kai',
    status: 'pending',
    service: ONCE,
    startDate: '2026-12-30',
    endDate: '2027-01-02',
    daySchedule: [
      { date: '2026-12-30', service: ONCE },
      { date: '2026-12-30', service: TWICE },
      { date: '2026-12-31', service: ONCE },
      { date: '2027-01-01', service: ONCE },
      { date: '2027-01-02', service: ONCE },
    ],
  };
  const decLines = monthlySchedule([conflicting], [], 2026, 11)[0].lines;
  assert.ok(decLines.every(line => line.range !== 'Dec 30 – Jan 2'));
});

test('sortInvoiceImportBookings sorts ISO timestamp dates accurately', () => {
  const oldest = { id: 'old', startDate: '2026-04-01T00:00:00.000Z', clientName: 'A' };
  const middle = { id: 'mid', startDate: '2026-05-10', clientName: 'B' };
  const newest = { id: 'new', startDate: '2026-05-15T14:00:00.000Z', clientName: 'C' };
  const invalid = { id: 'bad', startDate: 'not-a-date', clientName: 'D' };
  const sorted = sortInvoiceImportBookings([invalid, oldest, newest, middle]);
  assert.deepEqual(sorted.map(b => b.id), ['new', 'mid', 'old', 'bad']);
});
