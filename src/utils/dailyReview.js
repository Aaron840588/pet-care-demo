import { visitDate } from './visitDays.js';
import { clientBalances } from './earnings.js';
import { offsetDate } from './visitPlanning.js';

const cancelled = b => ['cancelled', 'canceled'].includes(b.status);
const clean = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const phone = value => String(value || '').replace(/\D/g, '').replace(/^63(?=9\d{9}$)/, '0');

export function visitBounds(b, today) {
  if (b.daySchedule?.length) {
    let next = '', last = '';
    for (const day of b.daySchedule) {
      const date = visitDate(day?.date);
      if (!date) continue;
      if (date >= today && (!next || date < next)) next = date;
      if (date > last) last = date;
    }
    return { next, last };
  }
  const start = visitDate(b.startDate || b.date);
  const last = visitDate(b.endDate) || start;
  return { last, next: start && last >= today ? (start < today ? today : start) : '' };
}

// Upcoming is date-based: a confirmed booking (pending or already marked
// active) whose next real visit is after today. Bookings already in progress
// show under today's visits instead, whatever their status says.
export function agenda(bookings, today) {
  const upcoming = [], tentative = [], overdue = [], undated = [];
  for (const b of bookings) {
    const status = b.status;
    if (!['active', 'tentative', 'pending'].includes(status)) continue;
    const { next, last } = visitBounds(b, today);
    if (!last || (!next && last >= today)) undated.push(b);
    else if (last < today) overdue.push({ ...b, last });
    else if (status === 'tentative') tentative.push({ ...b, next, last });
    else if (next > today) upcoming.push({ ...b, next, last });
  }
  const byDate = (a, b) => a.next.localeCompare(b.next);
  return { upcoming: upcoming.sort(byDate), tentative: tentative.sort(byDate),
    overdue: overdue.sort((a, b) => b.last.localeCompare(a.last)), undated };
}

// Older client records may store pets as one string or contain empty entries.
export function clientPets(client) {
  const pets = client?.pets;
  if (Array.isArray(pets)) return pets.filter(Boolean);
  return typeof pets === 'string' && pets.trim() ? [pets] : [];
}

export function clientIndex(clients, bookings, invoices, today) {
  const balances = clientBalances(clients, invoices, true);
  const cards = clients.map((client, i) => {
    const pets = clientPets(client).map(p => typeof p === 'string' ? p : p.name);
    const number = client.contact || client.phone;
    return { client, balance: balances[i], history: [], upcoming: [], total: 0,
      search: clean([client.name, number, client.address, client.area, ...pets].join(' ')),
      phone: phone(number) };
  });
  const byId = new Map(cards.map(card => [card.client.id, card]));
  for (const booking of bookings) {
    const card = byId.get(booking.clientId);
    if (!card || cancelled(booking)) continue;
    const { last, next } = visitBounds(booking, today);
    const past = booking.status === 'done' || (last && last < today);
    if (booking.status !== 'tentative') card.total += Number(booking.total ?? booking.finalTotal) || 0;
    if (past) card.history.push({ booking, date: last || '' });
    else card.upcoming.push({ booking, date: next || '' });
  }
  for (const card of cards) {
    card.history.sort((a,b) => b.date.localeCompare(a.date));
    card.upcoming.sort((a,b) => (a.date || 'z').localeCompare(b.date || 'z'));
  }
  return cards;
}

export function matchesClient(card, query) {
  const digits = phone(query);
  return card.search.includes(clean(query)) ||
    (digits.length >= 3 && /^[+\d\s()-]+$/.test(query) && card.phone.includes(digits));
}

export function possibleDuplicate(clients, form, id) {
  const number = phone(form.contact);
  return clients.find(c => c.id !== id && (
    (clean(form.name) && clean(c.name) === clean(form.name)) ||
    (number.length >= 7 && phone(c.contact || c.phone) === number)));
}

export function areaOf(client) {
  return String(client?.area || '').trim() || String(client?.address || '').split(',').pop().trim() || 'No area';
}

export function reviewItems(bookings, invoices, clients, today) {
  const billed = new Set(invoices.map(i => i.bookingId).filter(Boolean));
  const needsInvoice = [], keys = [], tomorrow = offsetDate(today, 1);
  const continuing = new Set();
  for (const b of bookings) {
    if (cancelled(b) || b.status === 'tentative') continue;
    const { last } = visitBounds(b, today);
    if (b.status !== 'done' && last > today) continuing.add(b.clientId);
    if (last === today && !billed.has(b.id)) needsInvoice.push(b);
  }
  for (const client of clients) {
    if (client.keyStatus === 'received' && !client.keyStays && !continuing.has(client.id)) keys.push(client);
  }
  return { needsInvoice, keys, tomorrow };
}
