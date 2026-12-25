import { dayStory } from './dayStory.js';
import { generateDateRange } from './dates.js';
import { offsetDate } from './visitPlanning.js';
import { clientPets } from './dailyReview.js';

export function periodSummary(bookings, clients, date, today, mode) {
  if (mode === 'Day') return dayStory(bookings, clients, date, today);
  const week = mode === 'Week';
  const first = week ? offsetDate(date, -(new Date(date).getUTCDay() + 6) % 7) : date.slice(0,8) + '01';
  const next = week ? offsetDate(first,7) : offsetDate(first,32).slice(0,8) + '01';
  const last = offsetDate(next,-1);
  const rows = new Map(), people = new Set();
  const byId = new Map(clients.map(c => [c.id,c]));
  let visits = 0, checked = 0, unknown = 0, busiest;
  const days = [], cache = new Map();
  for (const day of generateDateRange(first,last)) {
    const result = dayStory(bookings, [], day, today, cache);
    if (!result.rows.length) continue;
    const item = { day, visits: result.visits, checked: result.checked, unknown: result.unknown };
    days.push(item);
    if (!busiest || busiest.visits < item.visits) busiest = item;
    visits += item.visits;
    checked += item.checked;
    unknown += item.unknown;
    for (const row of result.rows) rows.set(row.id, { done: row.done || rows.get(row.id)?.done || 0 });
  }
  for (const b of bookings) if (rows.has(b.id) && byId.has(b.clientId)) people.add(b.clientId);
  const pets = [...people].reduce((n,id) => n + clientPets(byId.get(id)).length,0);
  const checkedPeople = new Set(bookings.filter(b => rows.get(b.id)?.done && byId.has(b.clientId)).map(b=>b.clientId));
  const achievement = { clients:checkedPeople.size,
    pets:[...checkedPeople].reduce((n,id)=>n+clientPets(byId.get(id)).length,0) };
  return { achievement, first, last, next, days, visits, checked, unknown, rows:[...rows.values()], busiest, clients:people.size, pets };
}
