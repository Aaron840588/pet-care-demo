import { visitDate, explicitDays } from './visitDays.js';
import { plannedCount } from './visitProgress.js';
export { frequency } from './visitDays.js';
import { generateDateRange } from './dates.js';

const shortMonth = new Intl.DateTimeFormat('en-PH', { month: 'short' });
const dayNumber = date => Number(date.slice(8));
const label = date => shortMonth.format(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1));

function formatDates(days) {
  const parts = [];
  for (let i = 0; i < days.length; i++) {
    const first = days[i];
    while (days[i + 1] === days[i] + 1) i++;
    parts.push(first === days[i] ? String(first) : `${first}–${days[i]}`);
  }
  return parts.join(', ');
}

function bookingLines(booking, first, last) {
  const start = visitDate(booking.startDate || booking.date);
  const end = visitDate(booking.endDate) || start;
  const explicit = booking.daySchedule?.length > 0;
  let allExplicit;
  const days = explicit
    ? (() => {
        if (!booking.daySchedule.some(day => {
          const d = visitDate(day?.date);
          return d && d >= first && d <= last;
        })) return [];
        allExplicit = explicitDays(booking);
        return [...allExplicit].filter(([date]) => date >= first && date <= last)
          .map(([date, day]) => ({ ...day, date }))
          .sort((a, b) => a.date.localeCompare(b.date));
      })()
    : start && start <= last && end >= first
      ? generateDateRange(start < first ? first : start, end > last ? last : end)
        .map(date => ({ date, service: booking.service, extraVisit: booking.extraVisit }))
      : [];
  if (!days.length) return [];

  const runs = [];
  for (const day of days) {
    const visits = day.conflictingCount ? 0 : plannedCount(day, booking, day.date).length;
    const previous = runs.at(-1);
    if (!previous || previous.visits !== visits) runs.push({ visits, dates: [] });
    runs.at(-1).dates.push(dayNumber(day.date));
  }

  return runs.map(({ visits, dates }, index) => {
    const everyOther = dates.length >= 3 && dates.every((d, i) => !i || d === dates[i - 1] + 2);
    let range = formatDates(dates);
    // A continuous stay spanning two months is easier to read as one range.
    if (runs.length === 1 && start && end && start.slice(0, 7) !== end.slice(0, 7)
      && (start >= first || end <= last)) {
      const full = generateDateRange(start, end, 62);
      const fullSet = explicit ? new Set(full) : null;
      const continuous = full.at(-1) === end && (!explicit || (
        full.length === allExplicit.size &&
        [...allExplicit.entries()].every(([date, day]) =>
          !day.conflictingCount && fullSet.has(date) && plannedCount(day, booking, date).length === visits)
      ));
      if (continuous) range = `${label(start)} ${dayNumber(start)} – ${label(end)} ${dayNumber(end)}`;
    }
    return {
      id: `${booking.id}-${index}`, firstDay: dates[0], range, visits, everyOther,
      status: booking.status,
    };
  });
}

export function monthlySchedule(bookings, clients, year, month) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const first = prefix + '01';
  const last = prefix + new Date(year, month + 1, 0).getDate();
  const names = new Map(clients.map(c => [c.id, c.name]));
  const groups = new Map();
  for (const booking of bookings) {
    if (['cancelled', 'canceled'].includes(booking.status)) continue;
    const lines = bookingLines(booking, first, last);
    if (!lines.length) continue;
    const name = names.get(booking.clientId) || booking.clientName || 'Unknown client';
    const key = booking.clientId || `legacy:${booking.clientName || booking.id}`;
    if (!groups.has(key)) groups.set(key, { key, name, lines: [] });
    groups.get(key).lines.push(...lines);
  }
  const result = [...groups.values()];
  for (const group of result) group.lines.sort((a, b) => a.firstDay - b.firstDay);
  return result.sort((a, b) => a.lines[0].firstDay - b.lines[0].firstDay || a.name.localeCompare(b.name));
}
