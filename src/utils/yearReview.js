import { clientBalances, groupByMonth, summarizeInvoices } from './earnings.js';
import { calcSavedLine, isSavedErrandLine } from './calculations.js';
import { clientPets } from './dailyReview.js';
import { visitDate } from './visitDays.js';
import { generateDateRange } from './dates.js';
import { summarizePeriod } from './periodSummary.js';

// Read-only year summary built from every loaded record. Money follows the
// Earnings tab (invoice dateSaved); visits come from the shared period summary
// so the monthly and year screens always agree.
const SKIPPED = ['cancelled', 'canceled', 'tentative'];
const normalize = text => String(text || '').trim().toLowerCase();
const petName = pet => String(typeof pet === 'string' ? pet : pet?.name || '').trim();
const roundCents = n => Math.round((Number(n) || 0) * 100) / 100;

export function defaultReviewYear(now = new Date()) {
  // In January the sitter is most likely looking back at the year that just ended.
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

export function visitDates(booking, year) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  if (Array.isArray(booking.daySchedule) && booking.daySchedule.length > 0) {
    const dates = booking.daySchedule.map(day => visitDate(day?.date))
      .filter(date => date >= first && date <= last);
    return [...new Set(dates)].sort();
  }
  const start = visitDate(booking.startDate || booking.date);
  const end = visitDate(booking.endDate) || start;
  if (!start || start > last || end < first) return [];
  return generateDateRange(start < first ? first : start, end > last ? last : end, 366);
}

export function reviewYears({ invoices = [], bookings = [] }, now = new Date()) {
  const years = new Set([now.getFullYear(), defaultReviewYear(now)]);
  for (const period of groupByMonth(invoices).keys()) {
    if (period >= 0) years.add(Math.floor(period / 12));
  }
  for (const booking of bookings) {
    for (const field of ['startDate', 'date', 'endDate']) {
      const date = visitDate(booking[field]);
      if (date) years.add(Number(date.slice(0, 4)));
    }
    for (const day of booking.daySchedule || []) {
      const date = visitDate(day?.date);
      if (date) years.add(Number(date.slice(0, 4)));
    }
  }
  return [...years].sort((a, b) => b - a);
}

function serviceName(line) {
  const name = String(line.customName || '').trim();
  if (isSavedErrandLine(line) || (line.isErrand === undefined && /pabili/i.test(name))) return 'Errands & Pabili';
  if (/^additional\s*\+?\d*\s*pets?$/i.test(name)) return 'Extra pets';
  return name || 'Other';
}

export function serviceTotals(invoices) {
  const totals = new Map();
  const add = (name, amount, days) => {
    const key = normalize(name);
    const row = totals.get(key) || { name, amount: 0, days: 0 };
    row.amount += amount;
    row.days += days;
    totals.set(key, row);
  };
  for (const invoice of invoices) {
    const lines = Array.isArray(invoice.lineItems) ? invoice.lineItems.filter(Boolean) : [];
    if (!lines.length) {
      const name = String(invoice.baseServiceName || '').split(',')[0].trim() || 'Other';
      add(name, Number(invoice.total) || 0, 0);
      continue;
    }
    for (const line of lines) {
      const { finalAmount } = calcSavedLine(line);
      const label = serviceName(line);
      const isErrand = isSavedErrandLine(line) || label === 'Errands & Pabili';
      add(label, Number(finalAmount) || 0, isErrand ? 0 : Math.max(1, Number(line.days) || 1));
    }
  }
  return [...totals.values()]
    .map(row => ({ ...row, amount: roundCents(row.amount) }))
    .filter(row => row.amount > 0 || row.days > 0)
    .sort((a, b) => b.amount - a.amount || b.days - a.days || a.name.localeCompare(b.name));
}

// Most-booked services by visit days, with what their invoice lines billed.
export function topServices(booked, billed, limit = 5) {
  // Years kept only as invoices (no bookings) still show what was billed.
  if (!booked.length) return billed.slice(0, limit);
  const amounts = new Map(billed.map(row => [normalize(row.name), row.amount]));
  return booked.slice(0, limit).map(({ name, count }) =>
    ({ name, days: count, amount: amounts.get(normalize(name)) ?? null }));
}

export function reviewYear({ invoices = [], bookings = [], clients = [] }, year) {
  const groups = groupByMonth(invoices);
  const months = Array.from({ length: 12 }, (_, month) =>
    ({ month, ...summarizeInvoices(groups.get(year * 12 + month) || []) }));
  const yearInvoices = months.flatMap(({ month }) => groups.get(year * 12 + month) || []);
  const money = summarizeInvoices(yearInvoices);
  const best = months.reduce((top, row) => row.collected > (top?.collected || 0) ? row : top, null);

  const visits = summarizePeriod({ bookings }, `${year}-01-01`, `${year}-12-31`);
  const byId = new Map(clients.map(client => [client.id, client]));
  // Older records may carry only a name. Match it to a profile when the name is unique.
  const byName = new Map();
  for (const client of clients) {
    const name = normalize(client.name);
    byName.set(name, byName.has(name) ? null : client.id);
  }
  const ownerKey = (id, name) => {
    if (id) return 'id:' + id;
    const match = byName.get(normalize(name));
    return match ? 'id:' + match : normalize(name) ? 'name:' + normalize(name) : '';
  };
  const served = new Set();
  for (const booking of bookings) {
    if (!booking || SKIPPED.includes(normalize(booking.status))) continue;
    if (!visitDates(booking, year).length) continue;
    served.add(ownerKey(booking.clientId, booking.clientName) || 'booking:' + booking.id);
  }

  const pets = new Map();
  const addPet = (owner, name) => {
    const clean = petName(name);
    if (clean) pets.set(owner + '|' + normalize(clean), clean);
  };
  for (const invoice of yearInvoices) {
    const owner = ownerKey(invoice.clientId, invoice.toName) || 'invoice:' + invoice.id;
    served.add(owner);
    // Invoices without a known client profile still list the pets billed.
    if (!(owner.startsWith('id:') && byId.has(owner.slice(3)))) {
      String(invoice.pets || '').split(/,|&|\/|\band\b/i).forEach(name => addPet(owner, name));
    }
  }
  for (const key of served) {
    const client = key.startsWith('id:') && byId.get(key.slice(3));
    if (client) clientPets(client).forEach(pet => addPet(key, pet));
  }

  const topClients = clientBalances(clients, yearInvoices).filter(row => row.count)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, 5);

  return {
    year,
    ...money,
    months,
    bestMonth: best && best.collected > 0 ? best.month : null,
    services: topServices(visits.services, serviceTotals(yearInvoices)),
    topClients,
    clientsServed: served.size,
    pets: [...pets.values()].sort((a, b) => a.localeCompare(b)),
    bookings: visits.bookings,
    tentative: visits.tentative,
    visitDays: visits.visitDays,
    undated: (groups.get(-1) || []).length,
  };
}
