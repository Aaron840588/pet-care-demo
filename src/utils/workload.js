import { overlapWarnings } from './overlaps.js';
import { savedTimes, validClock } from './visitTimes.js';
import { visitDate, explicitDays } from './visitDays.js';
import { generateDateRange } from './dates.js';
import { plannedCount } from './visitProgress.js';

export const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const repeatOptions = {
  daily: 'Every day', alternate: 'Every other day', weekly: 'Weekly',
  weekdays: 'Weekdays', weekends: 'Weekends', custom: 'Choose weekdays',
};

export function repeatDates(start, end, pattern, weekdays = []) {
  if (!start || !end) return { dates: [], error: 'Choose both dates.' };
  if (end < start) return { dates: [], error: 'End date must be on or after the start date.' };
  const range = generateDateRange(start, end, 366);
  if (!range.length || range[0] !== start || range.at(-1) !== end) {
    return { dates: [], error: 'Choose a valid range of up to 366 days.' };
  }
  const firstDay = new Date(start + 'T12:00:00').getDay();
  const dates = range.filter((_, i) => {
    const weekday = (firstDay + i) % 7;
    switch (pattern) {
      case 'daily': return true;
      case 'alternate': return i % 2 === 0;
      case 'weekly': return i % 7 === 0;
      case 'weekdays': return weekday >= 1 && weekday <= 5;
      case 'weekends': return weekday === 0 || weekday === 6;
      case 'custom': return weekdays.includes(weekday);
      default: return false;
    }
  });
  return { dates, error: dates.length ? '' : 'No matching dates. Choose another pattern or range.' };
}

// Only index the requested dates. Explicit day schedules take precedence over
// bounds, so a skipped day never consumes capacity. No Firestore reads here.
export function workload(bookings, dates, today, excludeId) {
  const days = new Map(dates.map(date => [date, {
    date, confirmed: 0, tentative: 0, unknown: 0, entries: [],
  }]));
  let first = '', last = '';
  for (const raw of dates) {
    const date = visitDate(raw) || raw;
    if (!date) continue;
    if (!first || date < first) first = date;
    if (!last || date > last) last = date;
  }
  if (!first) return days;
  for (const booking of bookings) {
    if ((excludeId && booking.id === excludeId) || ['cancelled', 'canceled'].includes(booking.status)) continue;
    const tentative = booking.status === 'tentative';
    const add = (date, day) => {
      const load = days.get(date);
      if (!load || (booking.status === 'done' && date > today)) return;
      const length = day.conflictingCount ? 0 : plannedCount(day, booking, date).length;
      if (!length || day.conflictingCount) load.unknown++;
      if (tentative) load.tentative += length;
      else load.confirmed += length;
      const times = day.conflictingCount ? [] : savedTimes(day, booking, date);
      load.entries.push({ booking, count: length, tentative, ...(times.length ? { times, separateTimes: Array.isArray(day.visitTimes) && day.visitTimes.some(validClock) } : {}) });
    };
    if (booking.daySchedule?.length) {
      let anyInRange = false;
      for (const day of booking.daySchedule) {
        const d = visitDate(day?.date);
        if (d && d >= first && d <= last) { anyInRange = true; break; }
      }
      if (!anyInRange) continue;
      for (const [date, day] of explicitDays(booking, days)) add(date, day);
    } else {
      const start = visitDate(booking.startDate || booking.date);
      const end = visitDate(booking.endDate) || start;
      if (!start || end < first || start > last) continue;
      for (const date of dates) if (start <= date && date <= end) add(date, booking);
    }
  }
  return days;
}

export function assess(load, limit, count, clientId, synced) {
  const duplicate = !!clientId && load.entries.some(e => e.booking.clientId === clientId);
  const left = limit - load.confirmed - load.tentative;
  const reasons = [];
  if (duplicate) reasons.push('Client already booked');
  if (count && load.confirmed + count > limit) reasons.push('Over daily limit');
  else if (count && count > left) reasons.push('Overlaps one to confirm');
  if (load.unknown || !count) reasons.push('Check visit count');
  if (!synced) reasons.push('Sync needed');
  return { left, reasons, fits: reasons.length === 0 };
}

export function reviewSchedule(bookings, schedule, today, editingId, clientId, limit, synced) {
  const loads = workload(bookings, schedule.map(day => day.date), today, editingId);
  const original = editingId && bookings.find(b => b.id === editingId);
  const conflicts = overlapWarnings(bookings, schedule, editingId);
  return schedule.map(day => {
    const load = loads.get(day.date);
    const { length } = plannedCount(day, original || {}, day.date);
    const assessment = assess(load, limit, length, clientId, synced);
    const reasons = [...assessment.reasons, ...(conflicts.get(day.date) || [])];
    return { ...load, requested: length, ...assessment, reasons, fits: !reasons.length };
  });
}
