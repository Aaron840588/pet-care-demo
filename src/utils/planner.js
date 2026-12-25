import { glanceWeek } from './glance.js';
import { visitDay, visitKey } from './visitDays.js';
import { fmtDate } from './dates.js';
import { clientPets } from './dailyReview.js';
import { petMeds } from './phone.js';

export function planWeek(bookings, clients, today, offset) {
  const { days, totals } = glanceWeek(bookings, clients, today, offset);
  const grid = new Map();
  const cache = new Map();
  const cancelled = bookings.filter(b => ['cancelled', 'canceled'].includes(b.status));
  for (const day of days) {
    day.rows = day.areas.flatMap(group => group.rows);
    day.cancelled = cancelled.filter(b => visitDay(b, day.date, cache));
    day.holds = 0;
    day.estimate = 0;
    day.unpriced = 0;
    for (const row of day.rows) {
      const { booking: b, tentative, visits } = row;
      const id = b.clientId ? 'client/' + b.clientId : 'booking/' + b.id;
      row.person = id;
      if (!grid.has(id)) grid.set(id, { id, name: row.name, cells: new Map() });
      const cells = grid.get(id).cells;
      const cell = cells.get(day.date) || { count: 0, checked: 0, held: false, unknown: false, rows: [] };
      cells.set(day.date, cell);
      cell.rows.push(row);
      cell.held ||= tentative;
      row.uncertain = !visits;
      cell.unknown ||= row.uncertain;
      if (!row.uncertain) cell.count += visits;
      if (tentative) {
        if (!row.uncertain) day.holds += visits;
        continue;
      }
      for (let i = 1; i <= visits; i++) {
        if (b.visitChecks?.[visitKey(day.date, i)] === true) cell.checked++;
      }
      const rawTotal = b.total ?? b.finalTotal;
      const total = Number(rawTotal);
      if (!['number', 'string'].includes(typeof rawTotal) || !String(rawTotal).trim() ||
        !Number.isSafeInteger(Math.round(total * 100)) || total < 0 || !row.of || !row.day) day.unpriced++;
      else {
        const cents = Math.round(total * 100);
        day.estimate += Math.floor(cents / row.of) + Number(row.day <= cents % row.of);
      }
    }
  }
  const people = [...grid.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const names = new Map();
  for (const person of people) {
    const key = person.name.trim().toLowerCase();
    if (!names.has(key)) names.set(key, []);
    names.get(key).push(person);
  }
  for (const group of names.values()) {
    if (group.length < 2) continue;
    group.forEach((person, i) => {
      person.name += ' (' + (i + 1) + ')';
      for (const cell of person.cells.values()) {
        for (const row of cell.rows) row.name = person.name;
      }
    });
  }
  return { days, totals, people };
}

export function capacity(day, limit, synced) {
  const left = limit - day.visits;
  if (!synced || day.unknown) return ['check', 'Check'];
  if (left < 0) return ['over', -left + ' over'];
  if (!left) return ['full', 'Full'];
  return ['open', day.visits ? left + ' open' : 'Rest day'];
}

export function reply(day, limit, synced) {
  if (!synced || day.unknown) return '';
  const left = limit - day.visits;
  return 'Hi! ' + (left > 0
    ? 'I have room for up to ' + left + (left === 1 ? ' visit' : ' visits') + ' on ' + fmtDate(day.date) +
      '. Could you send your area and pet care needs so I can confirm?'
    : 'My schedule is full on ' + fmtDate(day.date) + '. Would another date work?');
}

export function careFlags({ client, booking }, date) {
  const pets = clientPets(client);
  const day = visitDay(booking, date);
  const flags = [];
  if (pets.some(p => petMeds(p).length > 0)) flags.push('Medication');
  if (pets.some(p => p?.allergies)) flags.push('Allergies');
  if (client?.quickNotes?.care || booking.specialNeeds > 0 || day?.specialNeeds > 0 || String(day?.specialNeedsNote || '').trim()) flags.push('Special care');
  return flags;
}

export function cellLabel(cell) {
  if (!cell) return '–';
  if (!cell.unknown && !cell.held && cell.checked > 0 && cell.checked < cell.count) {
    return cell.checked + '/' + cell.count;
  }
  const done = !cell.unknown && !cell.held && cell.checked === cell.count;
  return (cell.count || '') + (cell.unknown ? '?' : '') + (cell.held ? '*' : done ? '✓' : '');
}

// Only the digest goes into device storage. Never duplicate private care notes there.
export function prepRevision({ booking, client, visits, times }, date, legacy = false) {
  const day = visitDay(booking, date);
  return JSON.stringify([date, booking.id, booking.clientId, booking.status, visits, times,
    booking.notes, booking.specialNeeds, day?.service, day?.specialNeeds, ...(legacy ? [] : [day?.specialNeedsNote]), day?.notes,
    client?.name, ...(legacy ? [] : [client?.contact || client?.phone || '']), client?.address, client?.area, client?.keyStatus, client?.keyNotes,
    client?.notes, client?.quickNotes, client?.pets]);
}

export function slotLabels(row) {
  if (!row.times?.some(Boolean)) return 'Date only';
  if (!row.separateTimes || row.visits < 2) return row.times.filter(Boolean).join(' / ');
  return Array.from({length:row.visits}, (_,i) => (i+1) + '. ' + (row.times[i] || 'Date only')).join(' / ');
}
