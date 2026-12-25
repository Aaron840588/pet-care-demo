import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addVisitDateToSchedule,
  bookingCost,
  bookingHasVisitOnDate,
  dayTemplate,
  getVisitDateBounds,
  resizeVisitSchedule,
  hasSkippedVisitDates,
  removeVisitDateFromSchedule,
  dayRows,
  everyOtherDay,
  resizeStay,
  datesFit,
  savedUnusedDiscount,
  changeDayDiscount,
} from './scheduleLogic.js';

test('legacy single dates appear on the calendar without filling skipped visits', () => {
  const old = { date: '2026-12-18' };
  assert.equal(bookingHasVisitOnDate(old, old.date), true);
  assert.equal(bookingHasVisitOnDate(old, '2026-12-19'), false);
  assert.equal(bookingHasVisitOnDate({ ...old, daySchedule: [{ date: '2026-12-21' }] }, old.date), false);
});

test('addVisitDateToSchedule adds a later visit date without filling skipped dates', () => {
  const schedule = addVisitDateToSchedule(
    [{ date: '2026-05-28', service: 'Basic Visit|200', time: '7AM' }],
    '2026-05-31',
    'Basic Visit|200',
  );

  assert.deepEqual(schedule.map((day) => day.date), ['2026-05-28', '2026-05-31']);
  assert.deepEqual(getVisitDateBounds(schedule), {
    startDate: '2026-05-28',
    endDate: '2026-05-31',
  });
  assert.equal(hasSkippedVisitDates(schedule), true);
});

test('removeVisitDateFromSchedule keeps the remaining selected dates and details', () => {
  const schedule = removeVisitDateFromSchedule([
    { date: '2026-05-28', service: 'Basic Visit|200', time: '7AM' },
    { date: '2026-05-29', service: 'Play & Visit|250', time: '8AM' },
    { date: '2026-05-31', service: 'Basic Visit|200', time: '9AM' },
  ], '2026-05-29');

  assert.deepEqual(schedule.map((day) => day.date), ['2026-05-28', '2026-05-31']);
  assert.equal(schedule[1].time, '9AM');
  assert.deepEqual(getVisitDateBounds(schedule), {
    startDate: '2026-05-28',
    endDate: '2026-05-31',
  });
});

test('bookingHasVisitOnDate honors selected daySchedule dates over the date range', () => {
  const booking = {
    startDate: '2026-05-28',
    endDate: '2026-05-31',
    daySchedule: [
      { date: '2026-05-28' },
      { date: '2026-05-31' },
    ],
  };

  assert.equal(bookingHasVisitOnDate(booking, '2026-05-28'), true);
  assert.equal(bookingHasVisitOnDate(booking, '2026-05-29'), false);
  assert.equal(bookingHasVisitOnDate(booking, '2026-05-31'), true);
});

import { calcDayTotal } from './calculations.js';

const TWICE = 'Twice-a-day|350';
const joDays = () => ['20', '21', '22', '23', '24', '26', '27'].map(d => ({
  date: '2026-12-' + d, service: TWICE, extraPets: 1,
  discounts: d === '22' ? { service: { amount: 50, label: 'promo' } } : undefined,
  specialNeedsNote: d === '24' ? 'Christmas Eve meds' : '',
}));
const dates = rows => rows.map(day => day.date.slice(5));
const sum = rows => rows.reduce((s, day) => s + calcDayTotal(day), 0);

test('dayTemplate copies the most-used service and its extra pets only', () => {
  const days = [...joDays(), { date: '2026-12-28', service: 'Basic|200', extraPets: 0, specialNeeds: 100 }];
  assert.deepEqual(dayTemplate(days, 'Basic|200'), { service: TWICE, extraPets: 1 });
  assert.deepEqual(dayTemplate([{ date: '2026-12-01' }], 'Basic|200'), { service: 'Basic|200', extraPets: 0 });
  assert.deepEqual(dayTemplate([], 'Basic|200'), { service: 'Basic|200', extraPets: 0 });
});

test('extending the end date keeps skipped days skipped and adds a day like the booking', () => {
  const before = joDays();
  const after = resizeVisitSchedule(before, '2026-12-20', '2026-12-28', dayTemplate(before, 'Basic|200'));
  assert.deepEqual(dates(after), ['12-20', '12-21', '12-22', '12-23', '12-24', '12-26', '12-27', '12-28']);
  const added = after.at(-1);
  assert.equal(added.service, TWICE);
  assert.equal(added.extraPets, 1);
  assert.equal(added.specialNeedsNote, '');
  assert.equal(sum(after), sum(before) + 400);
  // Existing days keep their discount and notes.
  assert.equal(after[2].discounts.service.amount, 50);
  assert.equal(after[4].specialNeedsNote, 'Christmas Eve meds');
});

test('moving the start trims and re-extends without bringing back gaps', () => {
  const before = joDays();
  const t = dayTemplate(before);
  const later = resizeVisitSchedule(before, '2026-12-23', '2026-12-27', t);
  assert.deepEqual(dates(later), ['12-23', '12-24', '12-26', '12-27']);
  const earlier = resizeVisitSchedule(before, '2026-12-18', '2026-12-27', t);
  assert.deepEqual(dates(earlier), ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24', '12-26', '12-27']);
  assert.equal(earlier[0].service, TWICE);
  const shorter = resizeVisitSchedule(before, '2026-12-20', '2026-12-25', t);
  assert.deepEqual(dates(shorter), ['12-20', '12-21', '12-22', '12-23', '12-24']);
  // Moving the whole stay past the old dates starts from the template.
  const moved = resizeVisitSchedule(before, '2027-01-05', '2027-01-06', t);
  assert.deepEqual(moved.map(d => [d.date, d.service, d.extraPets]), [['2027-01-05', TWICE, 1], ['2027-01-06', TWICE, 1]]);
});

test('resizing keeps unpadded legacy dates, builds a fresh range when empty and caps at 120 dates', () => {
  const legacy = [{ date: '2026-12-9', service: TWICE }, { date: '2026-12-11', service: TWICE }];
  assert.deepEqual(resizeVisitSchedule(legacy, '2026-12-09', '2026-12-12', dayTemplate(legacy)).map(d => d.date),
    ['2026-12-9', '2026-12-11', '2026-12-12']);
  const fresh = resizeVisitSchedule([], '2026-12-30', '2027-01-02', { service: 'Basic|200' });
  assert.deepEqual(fresh.map(d => [d.date, d.service]), [['2026-12-30', 'Basic|200'], ['2026-12-31', 'Basic|200'],
    ['2027-01-01', 'Basic|200'], ['2027-01-02', 'Basic|200']]);
  const long = resizeVisitSchedule(fresh, '2026-12-30', '2027-12-30', { service: 'Basic|200' });
  assert.equal(long.length, 120);
});

test('adding a visit date to an existing booking copies its service and extra pets', () => {
  const before = joDays();
  const next = addVisitDateToSchedule(before, '2026-12-25', 'Basic|200', '', dayTemplate(before));
  const added = next.find(day => day.date === '2026-12-25');
  assert.equal(added.service, TWICE);
  assert.equal(added.extraPets, 1);
  assert.equal(addVisitDateToSchedule(before, '2026-12-25', 'Basic|200').find(d => d.date === '2026-12-25').service, 'Basic|200');
});

test('the day list shows skipped dates, and a long gap as one line', () => {
  const days = ['2026-12-24', '2026-12-26'].map(date => ({ date, service: 'Basic Visit|250' }));
  const rows = dayRows(days, '2026-12-24', '2026-12-26');
  assert.deepEqual(rows.map(row => [row.date, row.day?.service || '']), [['2026-12-24', 'Basic Visit|250'], ['2026-12-25', ''], ['2026-12-26', 'Basic Visit|250']]);
  // A first or last day that was just skipped stays in the list.
  assert.deepEqual(dayRows(days, '2026-12-24', '2026-12-26', ['2026-12-27']).map(row => row.date).at(-1), '2026-12-27');
  const far = dayRows([...days, { date: '2027-01-10', service: 'Basic Visit|250' }], '2026-12-24', '2027-01-10');
  assert.deepEqual(far.slice(3), [{ date: '2026-12-27', until: '2027-01-09' }, far.at(-1)]);
  assert.equal(far.at(-1).day.date, '2027-01-10');
  // Every saved day has a row, even past the 120-date limit of the range.
  assert.equal(dayRows([...days, { date: '2027-12-24' }], '2026-12-24', '2027-12-24').filter(row => row.day).length, 3);
});

test('every other day keeps the first day, also over a new year', () => {
  const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map(date => ({ date }));
  assert.deepEqual(everyOtherDay(days), ['2026-12-31', '2027-01-02']);
});

test('the total in the form is the total that is saved', () => {
  const off = (type, amount) => ({ discounts: { [type]: { amount, label: 'Holiday' } } });
  const days = [
    { date: '2026-12-24', service: 'Basic Visit|350', extraPets: 1, ...off('extraPets', 50) },
    { date: '2026-12-26', service: 'Twice-a-day Visit|600', distance: 80.5 },
  ];
  const whole = { mode: 'total_flat', value: 100 };
  assert.deepEqual([bookingCost(days, whole).total, bookingCost(days, whole).saved, bookingCost(days, whole).perDay], [1030.5, 50, true]);
  // The extra pet is taken off again: its discount is hidden in the form, so it must not count.
  const none = [{ ...days[0], extraPets: 0 }, days[1]];
  const cost = bookingCost(none);
  assert.deepEqual([cost.total, cost.saved, cost.perDay], [1030.5, 0, false]);
  assert.equal(cost.days[0].discounts.extraPets.amount, 0);
  assert.equal(none[0].discounts.extraPets.amount, 50, 'what they typed is kept while the form is open');
  assert.deepEqual(bookingCost(cost.days).total, cost.total);
  // With no discount left on single days, an older discount on the whole booking counts again.
  assert.equal(bookingCost(none, whole).total, 930.5);
  assert.equal(bookingCost([]).total, 0);
});

// The booking form keeps the days as the sitter typed them (`stay`) while they only changes dates.
const stay = [['24', TWICE], ['26', 'Basic|200', 50], ['27', TWICE]].map(([n, service, distance = 0]) => ({ date: '2026-12-' + n, service, distance }));
const brief = days => days.map(day => [day.date.slice(5), day.service.split('|')[0], day.distance]);

test('a stay moved to other dates keeps services, gaps and charges, also when it gets longer or shorter', () => {
  const same = [['01-05', 'Twice-a-day', 0], ['01-07', 'Basic', 50], ['01-08', 'Twice-a-day', 0]];
  const move = end => brief(resizeStay(stay, {}, '2027-01-05', end).days);
  assert.deepEqual(move('2027-01-08'), same);
  assert.deepEqual(move('2027-01-09'), [...same, ['01-09', 'Twice-a-day', 0]]);
  assert.deepEqual(move('2027-01-07'), same.slice(0, 2));
  // New dates inside a long gap never empty the booking.
  const far = [stay[0], { ...stay[1], date: '2027-01-10' }];
  assert.deepEqual(brief(resizeStay(far, {}, '2026-12-28', '2026-12-30').days), [['12-28', 'Twice-a-day', 0]]);
});

test('a day marked "No visit" stays that way when the dates change', () => {
  const skipped = { '2026-12-28': { ...stay[0], date: '2026-12-28', distance: 75 } };
  const longer = resizeStay(stay, skipped, '2026-12-24', '2026-12-30');
  assert.deepEqual(dates(longer.days), ['12-24', '12-26', '12-27', '12-29', '12-30']);
  assert.deepEqual(Object.keys(longer.skipped), ['2026-12-28']);
  // Picked again as the last day: it comes back with its own charge.
  const back = resizeStay(stay, skipped, '2026-12-24', '2026-12-28');
  assert.deepEqual(brief(back.days).at(-1), ['12-28', 'Twice-a-day', 75]);
  assert.deepEqual(back.skipped, {});
  // A skipped day in the middle does not become a visit because the stay now ends there.
  const middle = resizeStay(stay, { '2026-12-25': { ...stay[0], date: '2026-12-25' } }, '2026-12-24', '2026-12-25');
  assert.deepEqual(dates(middle.days), ['12-24']);
  assert.equal([...longer.days, ...back.days].some(day => 'skipped' in day), false, 'nothing extra is saved');
  assert.equal(stay.length, 3);
});

test('a booking may end on a day without a visit, but never on cut or unreadable dates', () => {
  assert.equal(datesFit(stay, '2026-12-24', '2026-12-27'), true);
  assert.equal(datesFit(stay, '2026-12-23', '2026-12-28'), true);
  assert.equal(datesFit(stay, '2026-12-25', '2026-12-27'), false);
  assert.equal(datesFit(stay, '2026-12-24', ''), false);
  assert.equal(datesFit([], '2026-12-24', '2026-12-24'), false);
  const long = resizeStay(stay.slice(0, 1), {}, '2026-12-24', '2027-06-30').days;
  assert.equal(long.length, 120);
  assert.equal(datesFit(long, '2026-12-24', '2027-06-30'), false);
});

test('an old booking with a date twice shows a row for each saved day', () => {
  const rows = dayRows([stay[0], { ...stay[0], distance: 50 }], '2026-12-24', '2026-12-24');
  assert.deepEqual(rows.map(row => row.day.distance), [0, 50]);
});

test('a discount saved on a day without that charge keeps the price, one left behind by an edit goes', () => {
  const discounts = { extraPets: { amount: 50, label: 'Suki' } };
  const old = { date: '2026-12-24', service: 'Basic Visit|200', extraPets: 0, discounts };
  const cost = (day, saved) => bookingCost([day], undefined, saved).total;
  assert.equal(cost(old, [old]), 150); // opened and saved as it was
  assert.equal(bookingCost([old], undefined, [old]).days[0], old);
  const less = changeDayDiscount(old, 'extraPets', 'amount', 30);
  assert.equal(cost(less, [old]), 170); // changed by the sitter
  assert.equal(savedUnusedDiscount(old, 'extraPets', [old]), true);
  assert.equal(savedUnusedDiscount(old, 'distance', [old]), false);
  assert.equal(cost({ ...old, date: '2026-12-30' }, [old]), 150); // moved
  const withPet = { ...old, extraPets: 1 };
  assert.equal(cost({ ...withPet, extraPets: 0 }, [withPet]), 200); // pet taken off now
  assert.equal(cost(old), 200); // new booking
  assert.equal(cost(old, null), 200); // older booking without days
  assert.equal(cost(withPet, [withPet]), 200);
});

test('typing only a reason on an older day keeps its discount', () => {
  const old = { date: '2026-12-24', service: 'Basic Visit|200', dayDiscount: 50, dayDiscountNote: 'Loyalty', discounts: null };
  const named = changeDayDiscount(old, 'service', 'label', 'Suki');
  assert.equal(calcDayTotal(named), 150);
  assert.deepEqual(named.discounts.service, { amount: 50, label: 'Suki' });
  const changed = changeDayDiscount(old, 'service', 'amount', 20); // a new amount replaces it
  assert.equal(calcDayTotal(changed), 180);
  assert.equal(changed.discounts.service.label, 'Loyalty');
  const day = { service: 'Basic Visit|200', discounts: { service: { amount: 20, label: 'a' }, distance: { amount: 5, label: 'b' } } };
  assert.deepEqual(changeDayDiscount(day, 'service', 'label', 'c').discounts, { service: { amount: 20, label: 'c' }, distance: { amount: 5, label: 'b' } });
});
