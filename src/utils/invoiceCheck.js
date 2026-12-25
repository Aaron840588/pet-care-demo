import { importBookingLines, invoiceLines } from './invoiceLogic.js';
import { calcLine, calcSavedLine, isErrandLine } from './calculations.js';
import { getInvoiceBalance } from './dashboardLogic.js';
import { differentBookingTotal } from './phase16.js';
import { generateDateRange } from './dates.js';
import { visitDate } from './visitDays.js';

const cents = n => Math.round((Number(n) || 0) * 100) / 100;
export const isCancelledStatus = status => status === 'cancelled' || status === 'canceled';

// Small stable text hash (cyrb53). Only used to notice that something is different.
const hash = text => {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

// What a booking charges and on which dates, as one short text saved on its
// invoice. Visit times, notes and a status like Done are not part of it, so they
// never ask for a new invoice. Changing what goes in needs a new version number.
const VERSION = '1:';
const makeMark = (booking, dates, rows) => {
  const lines = rows.map(line =>
    [line.customName, Number(line.customRate) || 0, Number(line.days) || 1, calcLine(line).finalAmount]);
  return VERSION + hash(JSON.stringify([isCancelledStatus(booking.status), dates, lines]));
};
const rowDates = booking => booking.daySchedule.map(day => visitDate(day?.date)).sort();
export function bookingMark(booking) {
  const dates = booking.daySchedule?.length ? rowDates(booking)
    : [visitDate(booking.startDate || booking.date), visitDate(booking.endDate)];
  return makeMark(booking, dates, importBookingLines(booking));
}

// Is this still what `mark` was made from? An older booking gets a list of its days when it is
// edited. That writes the same days in another way and is no reason to look at its invoice.
export function sameBilling(mark, booking) {
  if (mark === bookingMark(booking)) return true;
  if (!booking.daySchedule?.length) {
    // Marked before the older booking's own charges were put on the invoice.
    const { extraVisit: _v, specialNeeds: _n, distance: _d, dayDiscount: _o, discounts: _c, ...plain } = booking;
    return mark === bookingMark(plain);
  }
  const dates = rowDates(booking), first = dates[0], last = dates.at(-1);
  if (!first || generateDateRange(first, last).join() !== dates.join()) return false;
  const lines = importBookingLines(booking);
  return [[first, last], ...(first === last ? [[first, '']] : [])].some(pair => mark === makeMark(booking, pair, lines));
}

// What is listed on a saved invoice. Empty for the oldest records.
export const savedLines = invoice => (invoice.lineItems || []).filter(line => line && typeof line === 'object');
const fromBooking = line => !!line._itemType && !isErrandLine(line);
const serviceDays = lines => lines.filter(line => line._itemType === 'service')
  .reduce((sum, line) => sum + Math.max(1, Number(line.days) || 1), 0);
const serviceDates = lines => lines.filter(line => line._itemType === 'service').map(line => line.note || '').sort().join();

// Did the booking change after this invoice was saved? null when all is well.
// Invoices from before the mark existed are only questioned when money is still
// due and the booking is cancelled or has another number of days. When the dates on the
// lines are still the booking's, the sitter typed the days on the invoice themselves.
function changeKind(invoice, booking, others) {
  const cancelled = isCancelledStatus(booking.status);
  if (String(invoice.bookingMark || '').startsWith(VERSION)) {
    if (sameBilling(invoice.bookingMark, booking)) return null;
    return cancelled ? 'cancelled' : 'changed';
  }
  if (!getInvoiceBalance(invoice)) return null;
  if (cancelled) return 'cancelled';
  const before = serviceDays(savedLines(invoice));
  if (!before || others) return null;
  const now = importBookingLines(booking);
  if (before === serviceDays(now)) return null;
  return serviceDates(now) && serviceDates(now) === serviceDates(savedLines(invoice)) ? null : 'changed';
}

// Every invoice whose booking changed, by invoice ID.
export function invoicesToCheck(invoices, bookings) {
  const byId = new Map(bookings.map(booking => [booking.id, booking]));
  const count = new Map();
  for (const { bookingId } of invoices) if (bookingId) count.set(bookingId, (count.get(bookingId) || 0) + 1);
  const found = new Map();
  for (const invoice of invoices) {
    const booking = invoice.bookingId && byId.get(invoice.bookingId);
    if (!booking) continue;
    const others = count.get(invoice.bookingId) - 1;
    const kind = changeKind(invoice, booking, others);
    if (kind) found.set(invoice.id, { kind, booking, others });
  }
  return found;
}

// The same invoice with the booking's lines of today. Errands and lines the sitter
// added themselves stay. null when it cannot be rebuilt safely: an old invoice
// without line details, or a booking split over several invoices.
export function updatedInvoice(invoice, { booking, others }, services) {
  const saved = savedLines(invoice);
  const first = saved.findIndex(fromBooking);
  if (first < 0 || others > 0) return null;
  const fresh = invoiceLines(booking, services).map(line => ({ ...line, isErrand: false }));
  const kept = saved.filter(line => !fromBooking(line));
  const before = saved.slice(0, first).filter(line => !fromBooking(line)).length;
  const lineItems = [...kept.slice(0, before), ...fresh, ...kept.slice(before)];
  const sum = (lines, key) => cents(lines.reduce((total, line) => total + (Number(calcSavedLine(line)[key]) || 0), 0));
  const discountBefore = sum(saved.filter(fromBooking), 'discountAmount');
  return {
    lineItems,
    total: sum(lineItems, 'finalAmount'),
    baseServiceName: lineItems.map(line => line.customName).filter(Boolean).join(', '),
    bookingMark: bookingMark(booking),
    // Shown to the sitter before they update, never saved.
    // The price agreed on, when the booking's lines do not come to it (older bookings).
    agreed: differentBookingTotal(booking, sum(fresh, 'finalAmount')),
    bookingLines: sum(fresh, 'finalAmount'),
    lostDiscount: sum(fresh, 'discountAmount') === 0 ? discountBefore : 0,
    typedTotal: Math.abs(cents(invoice.total) - sum(saved, 'finalAmount')) >= 0.01,
  };
}
