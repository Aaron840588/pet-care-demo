import { visitDate } from './visitDays.js';

export const STATUS_TEXT = { active: 'Active', pending: 'Upcoming', tentative: 'To confirm',
  done: 'Done', cancelled: 'Cancelled', canceled: 'Cancelled' };

export function firstVisitDate(booking) {
  if (booking?.daySchedule?.length) {
    return booking.daySchedule.map(day => visitDate(day?.date)).filter(Boolean).sort()[0] || '';
  }
  return visitDate(booking?.startDate || booking?.date);
}

function lastVisitDate(booking) {
  if (booking.daySchedule?.length) return booking.daySchedule.map(day => visitDate(day?.date)).filter(Boolean).sort().at(-1) || '';
  return visitDate(booking.endDate) || visitDate(booking.startDate || booking.date);
}

// An Upcoming booking reads as Active once its first visit date arrives. This is
// display only: the saved status is part of open booking drafts and preparation
// checks, so rewriting it at midnight would block or reset the sitter's unfinished work.
// Requests that still need confirmation, Done and Cancelled never change by date.
// With `billed` (ids of bookings that are invoiced or need no invoice), a stay that
// is over reads as Done, so the sitter never has to mark it. Also display only.
export function shownStatus(booking, today, billed) {
  const status = booking?.status || 'pending';
  if (['active', 'pending'].includes(status) && billed?.has(booking.id)) {
    const last = lastVisitDate(booking);
    if (last && today && last < today) return 'done';
  }
  if (status !== 'pending') return status;
  const first = firstVisitDate(booking);
  return first && today && first <= today ? 'active' : status;
}

// Show the client's current name on their bookings. In memory only. The name the
// booking was saved under stays searchable, and a removed client keeps it.
export function withClientName(booking, names) {
  const name = booking?.clientId && names.get(booking.clientId);
  if (!name || name === booking.clientName) return booking;
  return { ...booking, clientName: name, savedClientName: booking.clientName };
}
