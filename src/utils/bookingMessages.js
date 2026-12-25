import { generateDateRange, getDateParts } from './dates.js';
import { offsetDate } from './visitPlanning.js';
import { visitDate } from './visitDays.js';
import { peso } from './peso.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (date, sameMonth) => {
  const { m, d } = getDateParts(date);
  return sameMonth ? String(d) : `${MONTHS[m - 1]} ${d}`;
};

// "Dec 28 to Jan 2, Jan 5": consecutive dates become one range.
export function dateList(dates) {
  const runs = [];
  for (const date of [...new Set(dates.map(visitDate).filter(Boolean))].sort()) {
    const last = runs.at(-1);
    if (last && offsetDate(last[1], 1) === date) last[1] = date;
    else runs.push([date, date]);
  }
  return runs.map(([first, end]) => first === end ? short(first)
    : `${short(first)} to ${short(end, first.slice(0, 7) === end.slice(0, 7))}`).join(', ');
}

// The dates of a stay for a payment reminder. Many separate dates become the first and last.
export function stayDates(booking) {
  const dates = [...new Set(bookingDates(booking).map(visitDate).filter(Boolean))].sort();
  const text = dateList(dates);
  if (text.split(', ').length < 4) return text;
  return `${short(dates[0])} to ${short(dates.at(-1))}, ${dayCount(dates.length)}`;
}

const hi = name => `Hi${name?.trim() ? ' ' + name.trim() : ''}!`;
const dayCount = count => `${count} ${count === 1 ? 'day' : 'days'}`;

export function priceMessage({ name, dates, service, total }) {
  const [label, rate] = String(service).split('|');
  const each = dates.length > 1 && Math.abs(Number(rate) * dates.length - total) < 0.01 ? `₱${peso(rate)} a day, ` : '';
  return `${hi(name)} For ${dateList(dates)} (${dayCount(dates.length)}), ${label} is ${each}₱${peso(total)}${each ? ' in total' : ''}. Would you like me to hold these dates? 🐾 — Your sitter`;
}

export function bookingDates(booking) {
  const start = booking.startDate || booking.date;
  return booking.daySchedule?.length ? booking.daySchedule.map(day => day?.date)
    : start ? generateDateRange(start, booking.endDate || start) : [];
}

export function confirmationMessage(booking) {
  const dates = bookingDates(booking);
  const services = [...new Set((booking.daySchedule?.length ? booking.daySchedule : [booking])
    .map(day => String(day?.service || booking.service || '').split('|')[0]).filter(Boolean))].join(' + ');
  const total = Number(booking.total);
  return [`${hi(booking.clientName)} Your booking is confirmed. 🐾`, dates.length && `Dates: ${dateList(dates)}`,
    services && `Service: ${services}`, total > 0 && `Total: ₱${peso(total)}`, 'Thank you! — Your sitter'].filter(Boolean).join('\n');
}

export function openDatesMessage(dates) {
  return `Hi! I am still open on these dates: ${dateList(dates)}. Which ones do you need? 🐾 — Your sitter`;
}
