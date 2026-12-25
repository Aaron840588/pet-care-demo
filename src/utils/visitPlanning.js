import { visitDate } from './visitDays.js';
import { timesToCopy } from './visitTimes.js';
import { generateDateRange } from './dates.js';
import { makeDay } from './scheduleLogic.js';
import { workload } from './workload.js';
import { getInvoiceBalance } from './dashboardLogic.js';
import { peso } from './peso.js';

// UTC is used solely for arithmetic on calendar dates, including year boundaries.
function ordinal(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const value = Date.parse(date);
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === date
    ? value / 86400000 : NaN;
}
export function offsetDate(date, days) {
  const value = ordinal(date) + days;
  return Number.isInteger(value) ? new Date(value * 86400000).toISOString().slice(0, 10) : '';
}

export function weekAhead(bookings, today, offset = 0) {
  const dates = Array.from({ length: 7 }, (_, i) => offsetDate(today, offset + i));
  return [...workload(bookings, dates, today).values()];
}

export function dailyLimit(owner) {
  try {
    const saved = Number(localStorage.getItem('pc-daily-limit-' + owner));
    if (Number.isInteger(saved) && saved > 0 && saved <= 99) return saved;
  } catch { /* Storage can be disabled. */ }
  return 6;
}

export function repeatPlan(booking, firstDate) {
  if (!Number.isFinite(ordinal(firstDate))) return [];
  const start = visitDate(booking.startDate || booking.date);
  const end = booking.endDate ? visitDate(booking.endDate) : start;
  let days;
  if (booking.daySchedule?.length) {
    days = booking.daySchedule.map(d => ({ ...d, date: visitDate(d?.date) }));
  } else {
    const dates = generateDateRange(start, end);
    if (dates.at(-1) !== end) return [];
    days = dates.map(date => ({ ...booking, date }));
  }
  if (!days.length || days.length > 120 || days.some(d => !Number.isFinite(ordinal(d?.date)))) return [];
  days.sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(days.map(d => d.date)).size !== days.length) return [];
  const base = ordinal(days[0].date);
  const result = [];
  for (const day of days) {
    const service = day.service || booking.service;
    const date = offsetDate(firstDate, ordinal(day.date) - base);
    if (typeof service !== 'string' || !service.trim() || !Number.isFinite(ordinal(date))) return [];
    const item = makeDay(date, service);
    delete item.time;
    for (const key of ['extraPets', 'specialNeeds', 'distance', 'extraVisit']) {
      item[key] = Number(day[key] || 0);
      if (!Number.isFinite(item[key]) || item[key] < 0) return [];
    }
    result.push({ ...item, ...timesToCopy(day, booking, day.date) });
  }
  return result;
}

export function visitMessage(name, pets, checks) {
  const names = pets.map(p => typeof p === 'string' ? p : p?.name).filter(Boolean).join(', ');
  const count = checks.filter(check => check.checked).length;
  const status = count
    ? `I’ve completed ${count} of ${checks.length} ${checks.length === 1 ? 'visit' : 'visits'} today.`
    : 'Here’s a quick update for today.';
  return `Hi ${name}! ${names ? 'An update on ' + names + ' 🐾 ' : ''}${status}`;
}
// `dates` ("Dec 3 to 7") and `gcash` are left out when they are not known for sure.
export function paymentMessage(invoice, { dates = '', gcash = '', brief = false } = {}) {
  const amount = peso(getInvoiceBalance(invoice));
  const what = 'pet sitting' + (dates ? ` (${dates})` : '');
  return [`Hi ${invoice.toName || 'there'}!`,
    brief ? `The balance for ${what} is ₱${amount}.` : `A friendly reminder that the remaining balance for ${what} is ₱${amount}.`,
    gcash && `GCash: ${gcash}.`, 'Thank you! — Your sitter'].filter(Boolean).join(' ');
}
