import { getInvoiceBalance } from './dashboardLogic.js';
import { sortInvoiceImportBookings } from './bookingOrdering.mjs';
import { fmtDate } from './dates.js';
import { visitDate } from './visitDays.js';
import { peso } from './peso.js';
import { shownStatus } from './bookingStatus.js';

export const billingStatus = invoice => !getInvoiceBalance(invoice) ? 'Paid'
  : Number(invoice.paid) > 0 ? 'Partial' : 'Unpaid';

const labels = { done: 'Done', tentative: 'To confirm', active: 'Active', pending: 'Upcoming',
  canceled: 'Cancelled', cancelled: 'Cancelled' };

export function billingChoices(clients, bookings, invoices, today) {
  const billed = new Set(invoices.map(row => row.bookingId).filter(Boolean));
  const people = new Map(clients.map(client => {
    const pets = [].concat(client.pets ?? []).map(p => typeof p === 'string' ? p : p?.name).filter(Boolean);
    const summary = [client.name, pets.join(', '), client.area || client.address].filter(Boolean).join(' · ');
    return [client.id, { id: client.id, label: client.name, detail: summary,
      search: [summary, client.contact, client.phone, client.address].join(' ').toLowerCase() }];
  }));
  const choices = sortInvoiceImportBookings(bookings).map(b => {
    const person = people.get(b.clientId);
    const label = b.clientName || person?.label || 'Unknown client';
    const start = b.startDate || b.date || b.daySchedule?.[0]?.date;
    const end = b.endDate || b.daySchedule?.at(-1)?.date || start;
    const dates = !start ? 'Check dates' : start === end ? fmtDate(start) : fmtDate(start) + ' – ' + fmtDate(end);
    const status = labels[b.status && shownStatus(b, today, billed)] || 'Check status';
    const service = [...new Set((b.daySchedule?.length ? b.daySchedule : [b])
      .map(d => String(d?.service || b.service || '').split('|')[0]).filter(Boolean))].join(' + ');
    const total = b.total ?? b.finalTotal;
    const totalNum = total === '' || total == null ? NaN : Number(total);
    const amount = !Number.isFinite(totalNum) ? 'Check rate' : '₱' + peso(totalNum);
    const linked = billed.has(b.id);
    const detail = [dates, status, linked && 'Already invoiced', service, amount].filter(Boolean).join(' · ');
    return { id: b.id, label, detail, linked, start, end, booking: b,
      search: [label, person?.search, b.pets, detail, start, end].join(' ').toLowerCase() };
  });
  return { bookings: choices, clients: [...people.values()] };
}

export function filterChoices(rows, query, date) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const target = date ? visitDate(date) : '';
  return rows.filter(row => words.every(w => row.search.includes(w)) && (!date || (
    target && (row.booking?.daySchedule?.length
      ? row.booking.daySchedule.some(d => visitDate(d?.date) === target)
      : (() => {
          const start = visitDate(row.start);
          const end = visitDate(row.end) || start;
          return !!start && start <= target && target <= end;
        })())
  )));
}

export function billingWarning(booking, linked) {
  if (!booking) return '';
  const warnings = [];
  if (!['done','active','pending'].includes(booking.status)) {
    warnings.push('Booking status · ' + (labels[booking.status] || 'Unverified'));
  }
  if (linked) warnings.push('Already invoiced. Check Invoice Records for an existing bill.');
  return warnings.join(' ');
}
