import { visitDay } from './visitDays.js';
import { calendarDate } from './dates.js';
import { plannedCount, visitKey } from './visitProgress.js';

// Look at the chosen day only, including historical completed bookings.
// The visit checklist has one set of keys per booking and calendar date.
export function dayStory(bookings, clients, date, today, cache) {
  const people = new Map(clients.map(c => [c.id, c.name]));
  const seen = new Set();
  const rows = [];
  let visits = 0, checked = 0, unknown = 0;
  for (const b of bookings) {
    if (['tentative', 'cancelled', 'canceled'].includes(b.status) ||
      (b.status === 'done' && date > today) || (b.id && seen.has(b.id))) continue;
    const day = visitDay(b, date, cache);
    if (!day) continue;
    seen.add(b.id);
    const count = plannedCount(day, b, date).length;
    const checks = Array.from({ length: count }, (_, i) => b.visitChecks?.[visitKey(date, i + 1)] === true);
    const done = checks.filter(Boolean).length;
    visits += count;
    checked += done;
    if (!count || day.conflictingCount) unknown++;
    rows.push({ id: b.id, name: people.get(b.clientId) || b.clientName || 'Client',
      service: String(day.service || b.service || '').split('|')[0], checks, done });
  }
  rows.sort((a,b) => String(a.name).localeCompare(String(b.name)));
  return { rows, visits, checked, unknown };
}

// Strict allowlist for the shared image. Never pass a booking, client or DOM
// screenshot to the drawing code.
export function storyStats(summary, date, checkedOnly) {
  const count = checkedOnly ? summary.checked : summary.visits;
  if (!count || summary.unknown || !calendarDate(date)) return null;
  const bookings = checkedOnly ? summary.rows.filter(row => row.done > 0).length : summary.rows.length;
  return { date, count, bookings, checkedOnly };
}
