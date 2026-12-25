import { visitDate } from './visitDays.js';
import { areaOf, clientPets } from './dailyReview.js';
import { weekAhead } from './visitPlanning.js';

// Read-only private schedule. Story images use a separate count-only summary.
const petNames = client => clientPets(client)
  .map(p => typeof p === 'string' ? p : p?.name).map(n => String(n || '').trim()).filter(Boolean);

function visitDates(booking) {
  if (booking.daySchedule?.length) {
    return [...new Set(booking.daySchedule.map(d => visitDate(d?.date)).filter(Boolean))].sort();
  }
  const start = visitDate(booking.startDate || booking.date);
  const end = visitDate(booking.endDate) || start;
  return { length: (Date.parse(end) - Date.parse(start)) / 86400000 + 1,
    indexOf: date => (Date.parse(date) - Date.parse(start)) / 86400000 };
}

export function glanceWeek(bookings, clients, today, offset = 0) {
  const people = new Map(clients.map(c => [c.id, c]));
  const spans = new Map();
  const seenBookings = new Set(), seenPets = new Set(), seenAreas = new Set();
  const days = weekAhead(bookings, today, offset).map(load => {
    const groups = new Map(), dayPets = new Set(), dayBookings = new Set();
    for (const { booking, count, tentative, times, separateTimes } of load.entries) {
      if (dayBookings.has(booking.id)) continue;
      dayBookings.add(booking.id);
      const client = people.get(booking.clientId);
      if (!spans.has(booking.id)) spans.set(booking.id, visitDates(booking));
      const span = spans.get(booking.id);
      const names = petNames(client);
      const area = client ? areaOf(client) : 'No area';
      const row = {
        booking, client, tentative, visits: count, times, separateTimes,
        name: client?.name || booking.clientName || 'Client',
        pets: names, petCount: names.length,
        day: span.indexOf(load.date) + 1, of: span.length,
      };
      if (!groups.has(area)) groups.set(area, []);
      groups.get(area).push(row);
      seenBookings.add(booking.id);
      if (area !== 'No area') seenAreas.add(area);
      const owner = booking.clientId || booking.clientName || booking.id;
      names.forEach(n => { dayPets.add(owner + '|' + n); seenPets.add(owner + '|' + n); });
    }
    const areas = [...groups].map(([area, rows]) => ({
      area, rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
    })).sort((a, b) => b.rows.length - a.rows.length || a.area.localeCompare(b.area));
    return { date: load.date, isToday: load.date === today, bookings: dayBookings.size,
      pets: dayPets.size, visits: load.confirmed + load.tentative, unknown: load.unknown,
      tentative: load.entries.filter(e => e.tentative).length, areas };
  });
  return { days, totals: { bookings: seenBookings.size, pets: seenPets.size, areas: seenAreas.size } };
}
