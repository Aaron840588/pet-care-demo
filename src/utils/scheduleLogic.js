import { visitDay, visitDate } from './visitDays.js';
import { applyDiscount, calcDayDiscount, calcDaySubtotal, calcDayTotal } from './calculations.js';
import { dateSortValue, generateDateRange, getDateParts } from './dates.js';

const getServiceLabel = (b) => {
  if (b.daySchedule?.length > 0) {
    const svcs = [...new Set(b.daySchedule.map(d => d?.service?.split('|')[0]).filter(Boolean))];
    return svcs.length === 1 ? svcs[0] : 'Mixed';
  }
  return b.service?.split('|')[0] || '—';
};

const emptyDiscounts = () => ({
  service:      { amount: 0, label: '' },
  extraPets:    { amount: 0, label: '' },
  specialNeeds: { amount: 0, label: '' },
  distance:     { amount: 0, label: '' },
  extraVisit:   { amount: 0, label: '' },
});

const makeDay = (date, defaultService = '', defaultTime = '') => ({
  date,
  service:          defaultService,
  time:             defaultTime,
  extraPets:        0,
  specialNeeds:     0,
  specialNeedsNote: '',
  distance:         0,
  extraVisit:       0,
  dayDiscount:      0,
  dayDiscountNote:  '',
  discounts:        emptyDiscounts(),
});

const normalizeDay = (day) => ({
  ...makeDay(day.date, day.service || '', day.time || ''),
  ...day,
  dayDiscount: Number(day.dayDiscount || 0),
  dayDiscountNote: day.dayDiscountNote || '',
  discounts: day.discounts || (Number(day.dayDiscount) > 0 ? null : emptyDiscounts()),
});

const utcDay = (dateStr) => {
  const parts = getDateParts(dateStr);
  return parts ? Math.round(Date.UTC(parts.y, parts.m - 1, parts.d) / 86400000) : NaN;
};

const shiftDate = (dateStr, deltaDays) => {
  const parts = getDateParts(dateStr);
  if (!parts) return '';
  const d = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + deltaDays));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

const sortVisitSchedule = (schedule = []) => (
  [...schedule]
    .filter((day) => day?.date)
    .map(normalizeDay)
    .sort((a, b) => dateSortValue(a.date) - dateSortValue(b.date))
);

const getVisitDateBounds = (schedule = []) => {
  const sorted = sortVisitSchedule(schedule);
  return {
    startDate: sorted[0]?.date || '',
    endDate: sorted[sorted.length - 1]?.date || '',
  };
};

const buildVisitScheduleFromRange = (start, end, prevSchedule = [], defaultService = '', defaultTime = '') => {
  const dates = generateDateRange(start, end);
  return dates.map((date) => {
    const existing = prevSchedule.find((day) => day?.date === date);
    return normalizeDay(existing || makeDay(date, defaultService, defaultTime));
  });
};

// Most common value (ties: the one seen first in date order).
const mostUsed = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  let best, bestCount = 0;
  for (const [value, count] of counts) if (count > bestCount) { best = value; bestCount = count; }
  return best;
};

// What a newly added day of an existing booking should copy: the booking's
// most-used service and the extra pets on those days. Day-specific things
// (discounts, notes, special-needs/distance/extra-visit fees) start empty.
// The visit time comes along when those days all share it, so moving or
// extending a booking does not lose it. Different times are never guessed.
const timesOf = ({ time, visitTimes, visitEnds }) => ({
  ...(time ? { time } : {}),
  ...(visitTimes?.length ? { visitTimes: [...visitTimes] } : {}),
  ...(visitTimes?.length && visitEnds?.length ? { visitEnds: [...visitEnds] } : {}),
});
const dayTemplate = (schedule = [], fallbackService = '') => {
  const days = sortVisitSchedule(schedule);
  const service = mostUsed(days.map(day => day.service).filter(Boolean)) || fallbackService;
  const alike = days.filter(day => (day.service || fallbackService) === service);
  const extraPets = Number(mostUsed(alike.map(day => Number(day.extraPets || 0))) || 0);
  const times = alike.map(timesOf);
  const same = times.every(day => JSON.stringify(day) === JSON.stringify(times[0]));
  return { service, extraPets, ...(same ? times[0] : {}) };
};

const templateDay = (date, template = {}, defaultTime = '') => ({
  ...makeDay(date, template.service || '', defaultTime),
  ...timesOf(template),
  extraPets: Math.max(0, Number(template.extraPets || 0)),
});

// Changing the first/last date of a booking that already has days: keep ALL
// days still inside the new range exactly as they are (even over 120 days;
// skipped dates stay skipped), trim days outside it, and only add dates beyond
// the old first or last day built from the template (respecting the 120-date cap).
// `before` is the schedule as the sitter last typed it, before this row of date changes. The start
// and the end change one after the other, so the days between can be gone for a moment, and a
// wrong date is put right again. Everything on those days comes back from it.
const resizeVisitSchedule = (schedule = [], start, end, template = {}, defaultTime = '', before = schedule) => {
  const typed = sortVisitSchedule(before.length ? before : schedule);
  const visits = typed.filter(day => !day.skipped);
  if (!visits.length) return buildVisitScheduleFromRange(start, end, [], template.service || '', defaultTime);
  const from = dateSortValue(start), to = dateSortValue(end);
  if (!from || !to || to < from) return typed;
  const usual = before === schedule ? template : dayTemplate(visits, template.service);
  const inside = day => dateSortValue(day.date) >= from && dateSortValue(day.date) <= to;
  if (visits.some(inside)) return resizeDays(typed, start, end, usual, defaultTime);
  // No visit falls in the new dates, so the stay moved. While only the new start is chosen
  // nothing is guessed. After that every day keeps its service, times and charges, and gaps stay gaps.
  if (from === to && visits.length > 1) return [templateDay(start, usual, defaultTime)];
  const moved = utcDay(start) - utcDay(visits[0].date);
  return resizeDays(typed.map(day => ({ ...day, date: shiftDate(day.date, moved) })), start, end, usual, defaultTime);
};

const resizeDays = (current, start, end, template, defaultTime) => {
  const from = dateSortValue(start), to = dateSortValue(end);
  const { startDate: oldFirst, endDate: oldLast } = getVisitDateBounds(current);
  const first = dateSortValue(oldFirst), last = dateSortValue(oldLast);
  const visits = getVisitDateBounds(current.filter(day => !day.skipped));
  const kept = current.filter(day => {
    const val = dateSortValue(day.date);
    return val >= from && val <= to;
  }).map(({ skipped, ...day }) => {
    // Picked as the new first or last day, so it gets its visit back.
    const picked = (day.date === start && from < dateSortValue(visits.startDate)) || (day.date === end && to > dateSortValue(visits.endDate));
    return skipped && !picked ? { ...day, skipped } : day;
  });
  const remaining = Math.max(0, 120 - kept.filter(day => !day.skipped).length);
  const addedDates = [];
  if (remaining > 0 && from < first) {
    // Too long for one booking: keep the days next to the stay, so the missing one is the first
    // and `datesFit` sees it. A hole in the middle would be saved without a word.
    const nearest = shiftDate(oldFirst, -remaining);
    addedDates.push(...generateDateRange(dateSortValue(nearest) > from ? nearest : start, shiftDate(oldFirst, -1), remaining));
  }
  const leftAfterPrefix = remaining - addedDates.length;
  if (leftAfterPrefix > 0 && to > last) {
    addedDates.push(...generateDateRange(shiftDate(oldLast, 1), end, leftAfterPrefix));
  }
  const added = addedDates.map(date => templateDay(date, template, defaultTime));
  return sortVisitSchedule([...kept, ...added]);
};

// The same for a form that also remembers the days marked "No visit". They stay that way when
// the dates change. Only a skipped first or last day comes back, when the sitter picks it as that date again.
const resizeStay = (days, skipped, start, end, defaultService = '') => {
  const dates = new Set(days.map(day => day.date));
  const all = [...days, ...Object.values(skipped).filter(day => !dates.has(day.date)).map(day => ({ ...day, skipped: true }))];
  const result = { days: [], skipped: {} };
  for (const { skipped: off, ...day } of resizeVisitSchedule(all, start, end, dayTemplate(days, defaultService))) {
    if (off) result.skipped[day.date] = day;
    else result.days.push(day);
  }
  return result;
};

// A first or last date without a visit is fine, the day list shows it. Not fine: dates that
// cannot be read, days outside the dates, or a stay cut at 120 days.
const datesFit = (schedule = [], start, end) => {
  const { startDate, endDate } = getVisitDateBounds(schedule);
  if (startDate === start && endDate === end) return !!schedule.length;
  const [from, first, last, to] = [start, startDate, endDate, end].map(dateSortValue);
  return !!from && !!first && from <= first && last <= to && schedule.length < 120;
};

const addVisitDateToSchedule = (schedule = [], date, defaultService = '', defaultTime = '', template = null) => {
  if (!date) return sortVisitSchedule(schedule);
  const hasDate = schedule.some((day) => day?.date === date);
  const day = template ? templateDay(date, template, defaultTime) : makeDay(date, defaultService, defaultTime);
  const next = hasDate ? schedule : [...schedule, day];
  return sortVisitSchedule(next);
};

const removeVisitDateFromSchedule = (schedule = [], date) => (
  sortVisitSchedule(schedule.filter((day) => day?.date !== date))
);

// The booking's dates in order, with the days that have no visit. A long gap is one line.
// Every saved day has its own row, also when an old booking has a date twice.
const dayRows = (schedule = [], start, end, skipped = []) => {
  const days = new Map();
  for (const day of schedule) {
    if (!day?.date) continue;
    const date = visitDate(day.date) || day.date;
    days.set(date, [...(days.get(date) || []), day]);
  }
  // `start` and `end` can be cut at 120 dates, so days already in the booking are always added.
  const dates = [...new Set([...generateDateRange(start, end), ...days.keys(), ...skipped])]
    .sort((a, b) => dateSortValue(a) - dateSortValue(b));
  const rows = [];
  for (let i = 0; i < dates.length; i++) {
    let last = i;
    while (last < dates.length && !days.has(dates[last]) && !skipped.includes(dates[last])) last++;
    if (last - i > 6) {
      rows.push({ date: dates[i], until: dates[last - 1] });
      i = last - 1;
    } else if (days.has(dates[i])) rows.push(...days.get(dates[i]).map(day => ({ date: day.date, day })));
    else rows.push({ date: dates[i], day: undefined });
  }
  return rows;
};

// The dates to skip so that a visit falls on every second day, from the first one.
const everyOtherDay = (schedule = []) => {
  const dates = sortVisitSchedule(schedule).map(day => day.date);
  return dates.filter(date => (utcDay(date) - utcDay(dates[0])) % 2);
};

const hasSkippedVisitDates = (schedule = []) => {
  const sorted = sortVisitSchedule(schedule);
  if (sorted.length < 2) return false;
  const uniqueCount = new Set(sorted.map(day => visitDate(day.date)).filter(Boolean)).size;
  const { startDate, endDate } = getVisitDateBounds(sorted);
  const span = utcDay(endDate) - utcDay(startDate) + 1;
  return Number.isFinite(span) && span > uniqueCount;
};

const bookingHasVisitOnDate = (booking, date, cache) => {
  return !!visitDay(booking, date, cache);
};

const CHARGE_FIELDS = ['extraPets', 'specialNeeds', 'distance', 'extraVisit'];
const unusedDiscount = (day, field) => !(Number(day?.[field]) > 0) && Number(day?.discounts?.[field]?.amount) > 0;

// A discount on a charge the sitter has just taken off the day goes with it. Older versions could save
// such a discount on a day without the charge, and it is part of the price the client was told.
// `saved` is the booking's days as stored, so opening and saving never raises that price.
const savedUnusedDiscount = (day, field, saved) => {
  const same = (saved || []).filter(row => row?.date === day.date);
  return (same.length ? same : saved || []).some(row => unusedDiscount(row, field)); // or a day moved to another date
};
const dropUnusedDiscounts = (day, saved) => {
  const fields = CHARGE_FIELDS.filter(field => unusedDiscount(day, field) && !savedUnusedDiscount(day, field, saved));
  return fields.length ? { ...day, discounts: { ...day.discounts,
    ...Object.fromEntries(fields.map(field => [field, { amount: 0, label: '' }])) } } : day;
};

// One discount box of a day. An older day has one discount for everything: it moves to the box
// The sitter types in, so writing only a reason does not take the discount away.
const changeDayDiscount = (day, type, field, value) => {
  const older = !day.discounts && Number(day.dayDiscount) > 0;
  const from = older ? { ...emptyDiscounts(), [type]: { amount: Number(day.dayDiscount), label: day.dayDiscountNote || '' } } : day.discounts;
  return { ...day, ...(older ? { dayDiscount: 0, dayDiscountNote: '' } : {}),
    discounts: { ...from, [type]: { ...(from?.[type] || { amount: 0, label: '' }), [field]: value } } };
};

const getDayDiscountTotal = (schedule = []) =>
  schedule.reduce((sum, day) => sum + calcDayDiscount(day), 0);

const hasPerDayDiscounts = (schedule = []) => getDayDiscountTotal(schedule) > 0;

// The days of a booking as the form opens them. An older booking has no day list yet.
const openDays = (booking, defaultService = '', time = booking.timeText || '') => {
  if (booking.daySchedule?.length > 0) return booking.daySchedule.map(normalizeDay);
  const first = booking.startDate || booking.date;
  // Its charges, discounts and visit times stand on the booking itself and count for every day.
  // An extra visit is also a second visit to tick, so losing it here loses a visit.
  const own = {};
  for (const key of CHARGE_FIELDS) if (Number(booking[key]) > 0) own[key] = Number(booking[key]);
  for (const key of ['specialNeedsNote', 'dayDiscount', 'dayDiscountNote', 'discounts']) if (booking[key]) own[key] = booking[key];
  for (const key of ['visitTimes', 'visitEnds']) if (booking[key]?.length) own[key] = [...booking[key]];
  if (own.dayDiscount && !own.discounts) own.discounts = null; // the older kind, one for the whole day
  return generateDateRange(first, booking.endDate || first).map(date =>
    normalizeDay({ ...makeDay(date, booking.service || defaultService, time), ...own }));
};

// Only notes or the status of an older booking were edited: its days and price stay stored as they are.
const sameAsStored = (booking, days, total, defaultService = '') => !booking.daySchedule?.length
  && Number(booking.total) === total
  && JSON.stringify(days) === JSON.stringify(bookingCost(sortVisitSchedule(openDays(booking, defaultService))).days);

// An older booking can have a price that its days do not add up to: a service saved without its
// price, or a total the sitter agreed on. That is the price the client was told, so opening and saving
// must keep it, also the second time. `flat` is the difference. When the service itself has no
// price, `each` is what one such day costs, so adding or skipping a day still counts right.
const savedDifference = (booking, defaultService = '') => {
  const total = Number(booking?.total ?? booking?.finalTotal);
  if (!(total > 0)) return null; // never priced
  const days = openDays(booking, defaultService);
  const { total: counted } = bookingCost(days, booking.discount, booking.daySchedule);
  const flat = Math.round((total - counted) * 100) / 100;
  if (!days.length || Math.abs(flat) < 0.01) return null;
  const unpriced = days.filter(noPrice);
  return unpriced.length && flat > 0
    ? { each: flat / unpriced.length, services: [...new Set(unpriced.map(day => day.service))] }
    : { flat };
};
const noPrice = day => !(Number(day.service?.split('|')[1]) > 0);
const keptAmount = (days, kept) => !kept ? 0 : kept.services
  ? kept.each * days.filter(day => noPrice(day) && kept.services.includes(day.service)).length : kept.flat;

// What a booking costs. The form shows it and saving stores it, so both are always the same.
// Discounts on single days replace the older discount on the whole booking.
// `savedDays` are the days as stored, for a booking that is being edited, and `difference` is
// what its saved price has on top of them (savedDifference).
const bookingCost = (schedule = [], discount, savedDays, difference = null) => {
  const cents = (n) => Math.round(n * 100) / 100;
  const days = schedule.map(day => dropUnusedDiscounts(day, savedDays));
  const perDay = hasPerDayDiscounts(days);
  const gross = cents(days.reduce((sum, day) => sum + calcDaySubtotal(day), 0));
  const counted = cents(perDay ? days.reduce((sum, day) => sum + calcDayTotal(day), 0)
    : applyDiscount(gross, days.length, discount));
  const total = cents(Math.max(0, counted + keptAmount(days, difference)));
  return { days, perDay, gross, total, saved: cents(gross - counted), kept: cents(total - counted) };
};

export {
  getServiceLabel,
  emptyDiscounts,
  makeDay,
  normalizeDay,
  sortVisitSchedule,
  getVisitDateBounds,
  buildVisitScheduleFromRange,
  addVisitDateToSchedule,
  dayTemplate,
  resizeVisitSchedule,
  resizeStay,
  datesFit,
  removeVisitDateFromSchedule,
  dayRows,
  everyOtherDay,
  hasSkippedVisitDates,
  bookingHasVisitOnDate,
  savedUnusedDiscount,
  changeDayDiscount,
  getDayDiscountTotal,
  hasPerDayDiscounts,
  openDays,
  savedDifference,
  sameAsStored,
  bookingCost,
};
