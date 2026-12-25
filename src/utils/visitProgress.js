import { savedTimes } from './visitTimes.js';
import { plannedCount, visitKey, visitDay } from './visitDays.js';

export { plannedCount, visitKey };

export function dailyVisits(bookings, clients, date) {
  const people = new Map(clients.map(client => [client.id, client]));
  const rows = [];
  for (const booking of bookings) {
    if (['done', 'tentative', 'cancelled', 'canceled'].includes(booking.status)) continue;
    const day = visitDay(booking, date);
    if (!day) continue;
    const { length, countKey, custom } = plannedCount(day, booking, date);
    const client = people.get(booking.clientId);
    const checks = Array.from({ length: day.conflictingCount ? 0 : length }, (_, i) => {
      const key = visitKey(date, i + 1);
      return { key, checked: booking.visitChecks?.[key] === true };
    });
    const times = day.conflictingCount ? [] : savedTimes(day, booking, date);
    rows.push({ booking, client, ...(times.length ? { times } : {}), name: client?.name || booking.clientName || 'Client',
      service: String(day.service || booking.service || '').split('|')[0],
      checks, countKey, custom: custom && !day.conflictingCount, uncertain: !length || !!day.conflictingCount });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export function paymentMatches(invoice, expected, changes = {}) {
  return !!invoice && ['toName', 'pets', 'baseServiceName', 'dateSaved'].every(key =>
    !(key in changes) || invoice[key] === expected[key])
    && Number(invoice.total || 0) === Number(expected.total || 0)
    && Number(invoice.paid || 0) === Number(expected.paid || 0)
    && Number(invoice.tip || 0) === Number(expected.tip || 0)
    && invoice.paymentRevision === expected.paymentRevision;
}

export function duplicateInvoice(invoices, bookingId, draftId) {
  return invoices.find(invoice => (draftId && invoice.sourceDraftId === draftId)
    || (bookingId && invoice.bookingId === bookingId));
}
