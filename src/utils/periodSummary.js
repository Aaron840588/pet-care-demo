import { visitDate, explicitDays } from './visitDays.js';
import { calendarDate, generateDateRange } from './dates.js';
import { summarizeInvoices } from './earnings.js';
import { plannedCount } from './visitProgress.js';

// Shared by the monthly and year-end summaries so both screens agree.
// Read-only: works on records already in memory and never writes anything.

const normStatus = status => String(status || '').trim().toLowerCase();
const cancelled = status => ['cancelled', 'canceled'].includes(normStatus(status));

// Same date rule as groupByMonth: the calendar part of dateSaved, if valid.
export function invoiceDay(invoice) {
  const match = /^(\d{4}-\d{1,2}-\d{1,2})(?:T.*)?$/.exec(String(invoice?.dateSaved || '').trim());
  return match ? calendarDate(match[1]) : '';
}

// Visit dates of one booking that fall inside [from, to].
function visitDays(booking, from, to) {
  if (booking.daySchedule?.length) {
    return [...explicitDays(booking)].filter(([date]) => date >= from && date <= to);
  }
  const start = visitDate(booking.startDate || booking.date);
  const end = visitDate(booking.endDate) || start;
  if (!start || end < start || end < from || start > to) return [];
  return generateDateRange(start < from ? from : start, end > to ? to : end, 400)
    .map(date => [date, booking]);
}

const serviceName = service => String(service || '').split('|')[0].trim();

export function summarizePeriod({ invoices = [], bookings = [] }, from, to) {
  const rows = invoices.filter(invoice => {
    const date = invoiceDay(invoice);
    return date && date >= from && date <= to;
  });
  const result = {
    ...summarizeInvoices(rows),
    bookings: 0, tentative: 0, visitDays: 0, visits: 0, uncounted: 0, clients: 0, services: [],
  };
  const clients = new Set();
  const services = new Map();
  for (const booking of bookings) {
    if (!booking || cancelled(booking.status)) continue;
    const days = visitDays(booking, from, to);
    if (!days.length) continue;
    if (normStatus(booking.status) === 'tentative') {
      result.tentative++;
      continue;
    }
    result.bookings++;
    const who = booking.clientId || String(booking.clientName || '').trim().toLowerCase();
    if (who) clients.add(who);
    for (const [date, day] of days) {
      result.visitDays++;
      const { length } = plannedCount(day, booking, date);
      if (length && !day.conflictingCount) result.visits += length;
      else result.uncounted++;
      const name = serviceName(day.service || booking.service) || 'Other';
      services.set(name, (services.get(name) || 0) + 1);
    }
  }
  result.clients = clients.size;
  result.services = [...services].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return result;
}

export function monthBounds(year, monthIndex) {
  const month = String(monthIndex + 1).padStart(2, '0');
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return [`${year}-${month}-01`, `${year}-${month}-${last}`];
}
