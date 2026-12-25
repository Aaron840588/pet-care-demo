import { dailyVisits } from './visitProgress.js';

// Confirmed visits on an earlier day that were never ticked. `keep` holds the
// bookings touched in this view so a tick can still be undone.
export function missedVisits(bookings, clients, date, keep = new Set()) {
  if (!date) return [];
  return dailyVisits(bookings, clients, date).filter(row => keep.has(row.booking.id) ||
    (row.custom && !row.checks.length) || row.checks.some(check => !check.checked));
}

// How many visits those rows still ask for. A day without a visit count yet asks for one answer.
export const unticked = rows => rows.reduce((sum, { checks }) =>
  sum + (checks.length ? checks.filter(check => !check.checked).length : 1), 0);
