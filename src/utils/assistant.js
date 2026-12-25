import { visitDate, visitDay } from './visitDays.js';
import { offsetDate } from './visitPlanning.js';

export function filterVisits(rows, filter) {
  if (filter === 'All') return rows;
  return rows.filter(row => {
    const done = !row.uncertain && row.checks.length > 0 && row.checks.every(c => c.checked);
    return filter === 'Completed' ? done : !done;
  });
}

export function extraUpdates(name, pets) {
  const names = pets.map(p=>typeof p==='string'?p:p?.name).filter(Boolean);
  const hi = 'Hi ' + name + '! ';
  const subject = names.length === 1 ? ' for ' + names[0] : '';
  return [
    {label:'On my way',text:hi+'I’m on my way for the visit. 🐾'},
    {label:'Feeding',text:hi+'Feeding is complete'+subject+'. 🐾'},
    {label:'Medication',text:hi+'I’ve given the scheduled medication'+subject+'.'},
  ];
}

// Only linked clients with no earlier confirmed service date in the available history.
export function firstClients(bookings,date) {
  const first = new Set();
  const prior = new Set();
  for (const b of bookings) {
    if (!b.clientId || ['tentative','cancelled','canceled'].includes(b.status)) continue;
    const dates = b.daySchedule?.length ? b.daySchedule.map(d=>visitDate(d?.date)) : [visitDate(b.startDate || b.date)];
    if (dates.some(d=>!d || d<date)) prior.add(b.clientId);
    if (dates.includes(date)) first.add(b.clientId);
  }
  for (const id of prior) first.delete(id);
  return first;
}

export function prepAlerts(row, first, continuing) {
  const c = row.client;
  return [
    !String(c?.address || '').trim() && 'Check address',
    !String(c?.contact || c?.phone || '').trim() && 'Check contact',
    c?.keyStatus === 'pending' && 'Collect key',
    c?.keyStatus === 'received' && !c.keyStays && row.day === row.of && !continuing?.has(c?.id) && 'Return key',
    first?.has(c?.id) && !row.tentative && 'First scheduled visit',
  ].filter(Boolean);
}

// Deliberately manual. Only recognize this account's old, checked prep fingerprints.
export function oldPrep(storage, owner, today) {
  if (!owner || !today || visitDate(today)!==today) return [];
  const cutoff = offsetDate(today,-90);
  const prefix = JSON.stringify(['pc-prep',owner]).slice(0,-1)+',';
  const found = [];
  for (let i=0;i<storage.length;i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    let parts;
    try { parts = JSON.parse(key); } catch { continue; }
    const date = parts[2];
    if (parts.length!==5 || typeof parts[3]!=='string' || !parts[3] ||
        (parts[4]!==null && typeof parts[4]!=='string') || !date || visitDate(date)!==date || date>=cutoff) continue;
    const value = storage.getItem(key);
    if (/^[a-f0-9]{64}$/.test(value)) found.push({key,value});
  }
  return found;
}

// Keep the editor and its original draft key alive, even when the underlying
// visit changes. Never apply old template text to a different client or day.
export function visitMessageCurrent(draft, today, current, client) {
  const { booking, date } = draft;
  const target = draft.index === 'tomorrow' ? offsetDate(today,1) : today;
  if (target !== date || !current || current.id !== booking.id ||
      current.clientId !== booking.clientId ||
      // Linked bookings show the current client name, and that name is checked below.
      (!booking.clientId && current.clientName !== booking.clientName) ||
      current.status !== booking.status || !visitDay(current,date)) return false;
  if (client?.id !== draft.client?.id || client?.name !== draft.client?.name ||
      JSON.stringify(client?.pets) !== JSON.stringify(draft.client?.pets)) return false;
  return booking.service === current.service && booking.timeText === current.timeText &&
    booking.dateOnly === current.dateOnly && JSON.stringify(visitDay(booking,date)) === JSON.stringify(visitDay(current,date)) &&
    JSON.stringify(booking.visitChecks) === JSON.stringify(current.visitChecks);
}
