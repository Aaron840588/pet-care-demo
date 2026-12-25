import { visitBounds } from './dailyReview.js';
import { offsetDate } from './visitPlanning.js';
import { visitDate } from './visitDays.js';

const skipped = booking => ['tentative', 'cancelled', 'canceled'].includes(booking?.status);
const clean = name => String(name || '').trim().toLowerCase();

// An invoice typed for the same client around the stay, without choosing the
// booking. It may or may not be for this stay, so the sitter is told and decides.
export function typedInvoice(booking, invoices, today) {
  const first = visitBounds(booking, '0001-01-01').next || visitBounds(booking, today).last;
  return invoices.find(row => !row.bookingId && first && visitDate(row.dateSaved) >= offsetDate(first, -7)
    && (row.clientId ? row.clientId === booking.clientId : clean(row.toName) === clean(booking.clientName))) || null;
}

const stillAhead = (booking, bookings, date) => bookings.some(row => row.id !== booking.id && row.clientId === booking.clientId
  && !skipped(row) && row.status !== 'done' && visitBounds(row, date).last > date);

// Regular clients let the sitter keep the key (`keyStays`). Nothing asks them to give that one back.
export const holdsKey = client => client?.keyStatus === 'received' && !client.keyStays;

// The last visit of this stay is on `date`, and the sitter holds the key with no other stay ahead.
export const keyGoesBack = (booking, client, bookings, date) => holdsKey(client)
  && visitBounds(booking, date).last === date && !stillAhead(booking, bookings, date);

// What is left to do for one booking whose last visit day has come: make its
// invoice, return the key. Once it is over and invoiced it counts as done by
// itself (`closed`), without a tap. `keyHeld` stays false while the same
// client has another stay ahead, because the sitter keeps the key for that one.
// `noInvoice` tells which bookings the sitter said need no invoice.
export function finishSteps(booking, { invoices, clients, bookings, today, noInvoice = () => false }) {
  const client = clients.find(row => row.id === booking.clientId);
  const invoice = invoices.find(row => row.bookingId === booking.id) || null;
  const { last } = visitBounds(booking, today);
  const billed = !!invoice || noInvoice(booking.id), open = booking.status !== 'done';
  return {
    booking, client, invoice, last, billed, open, closed: !open || (billed && !!last && last < today),
    typed: invoice ? null : typedInvoice(booking, invoices, today),
    keyHeld: holdsKey(client) && !stillAhead(booking, bookings, today),
  };
}

// Bookings to finish, oldest first: no invoice yet, or the key is still with the sitter.
// One already done is only listed for a week, so old records never pile up here.
export function bookingsToFinish(data) {
  const { bookings, today } = data;
  const from = offsetDate(today, -7);
  return bookings.filter(booking => !skipped(booking)).flatMap(booking => {
    const { last } = visitBounds(booking, today);
    if (!last || last > today || (booking.status === 'done' && last < from)) return [];
    const steps = finishSteps(booking, data);
    return !steps.billed || steps.keyHeld ? [steps] : [];
  }).sort((a, b) => a.last.localeCompare(b.last))
    // One key, one row: a finished stay is not repeated when a later one of the client is listed.
    .filter((row, i, all) => !row.billed || !all.slice(i + 1).some(later => later.client === row.client));
}

// Stays with no invoice, newest first. The last two weeks are `recent`.
export function notInvoiced(bookings, invoices, today) {
  const from = offsetDate(today, -14);
  const linked = new Set(invoices.map(row => row.bookingId).filter(Boolean));
  return bookings.flatMap(booking => {
    if (skipped(booking) || linked.has(booking.id)) return [];
    const { last } = visitBounds(booking, today);
    if (!last || last > today || (last === today && booking.status !== 'done')) return [];
    return [{ booking, last, recent: last >= from }];
  }).sort((a, b) => b.last.localeCompare(a.last));
}

export function thankYouMessage(name, pets) {
  const names = pets.length > 1 ? pets.slice(0, -1).join(', ') + ' and ' + pets.at(-1) : pets[0];
  return `Hi${name?.trim() ? ' ' + name.trim() : ''}! Thank you for trusting me with ${names || 'your pets'}. 🐾 Message me anytime you need a sitter again! — Your sitter`;
}
