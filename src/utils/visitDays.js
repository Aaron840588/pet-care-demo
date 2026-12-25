import { calendarDate } from './dates.js';

export function frequency(day, booking) {
  const service = String(day.service || booking.service || '').split('|')[0].toLowerCase();
  const count = service.match(/\b(\d+)\s*[x×]/)?.[1];
  let visits = count ? Number(count) : 0;
  if (!visits && /\b(twice|two visits)\b/.test(service)) visits = 2;
  if (!visits && /\b(once|basic visit|play & visit|single visit)\b/.test(service)) visits = 1;
  // extraVisit is a peso charge, never a numeric count.
  if (visits && Number(day.extraVisit) > 0) visits++;
  return visits;
}

export const visitDate = value => calendarDate(typeof value === 'string' ? value.split('T')[0] : '');

// One set of checklist keys per booking and date. Preserve the first row for
// existing checklists, flag inconsistent counts so they can't be shared.
export function explicitDays(booking, requested) {
  const days = new Map();
  for (const day of booking.daySchedule) {
    const date = visitDate(day?.date);
    if (!date || (requested && !requested.has(date))) continue;
    const previous = days.get(date);
    if (!previous) days.set(date, day);
    else if (frequency(previous, booking) !== frequency(day, booking)) {
      days.set(date, { ...previous, conflictingCount: true });
    }
  }
  return days;
}

export function visitDay(booking, date, cache) {
  if (!booking || !date) return;
  if (Array.isArray(booking.daySchedule) && booking.daySchedule.length) {
    const days = cache?.get(booking) || explicitDays(booking);
    cache?.set(booking, days);
    return days.get(date);
  }
  const start = visitDate(booking.startDate || booking.date);
  if (start && start <= date && date <= (visitDate(booking.endDate) || start)) return booking;
}

export function visitKey(date, index) {
  return 'd' + date.replaceAll('-', '') + '_v' + index;
}

export function plannedCount(day, booking, date) {
  const count = frequency(day, booking);
  const countKey = visitKey(date, 'count');
  const custom = !count || count > 24;
  const planned = custom ? Number(booking.visitChecks?.[countKey]) : count;
  const length = Number.isInteger(planned) && planned > 0 && planned <= 24 ? planned : 0;
  return { countKey, custom, length };
}
