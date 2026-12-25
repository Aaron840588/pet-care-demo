import { getDateParts } from './dates.js';
import { visitBounds } from './dailyReview.js';

const toMillis = (value) => {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return Number(value.toMillis()) || 0;
  if (typeof value.toDate === 'function') return value.toDate()?.getTime?.() || 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value.seconds === 'number') {
    return (value.seconds * 1000) + Math.floor((value.nanoseconds || 0) / 1000000);
  }
  return 0;
};

const localDateMillis = (dateString) => {
  const parts = getDateParts(dateString);
  if (!parts) return 0;
  return new Date(parts.y, parts.m - 1, parts.d).getTime();
};

export const getBookingCreatedSortValue = (booking) => toMillis(booking?.createdAt);

export const sortInvoiceImportBookings = (bookings = []) => (
  [...bookings].sort((a, b) => {
    const dateDiff = localDateMillis(b?.startDate || b?.date || b?.daySchedule?.[0]?.date) - localDateMillis(a?.startDate || a?.date || a?.daySchedule?.[0]?.date);
    if (dateDiff !== 0) return dateDiff;

    const createdDiff = getBookingCreatedSortValue(b) - getBookingCreatedSortValue(a);
    if (createdDiff !== 0) return createdDiff;

    const clientDiff = String(a?.clientName || '').localeCompare(String(b?.clientName || ''));
    if (clientDiff !== 0) return clientDiff;

    return String(a?.id || '').localeCompare(String(b?.id || ''));
  })
);

// For Active, Upcoming and To confirm: the soonest visit first. Stays that are
// already over come last, with the latest one on top.
export function soonestFirst(bookings, today) {
  return bookings.map(booking => ({ booking, ...visitBounds(booking, today) }))
    .sort((a, b) => (a.next ? 0 : 1) - (b.next ? 0 : 1)
      || (a.next ? a.next.localeCompare(b.next) || a.last.localeCompare(b.last) : b.last.localeCompare(a.last)))
    .map(row => row.booking);
}
