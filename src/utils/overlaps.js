import { minutes, savedTimes } from './visitTimes.js';
import { explicitDays, visitDate } from './visitDays.js';

const ordinal = date => Date.parse(date) / 60000;

// A lone clock reading is a point. An explicit end is exclusive, so visits
// can be back-to-back. No implicit visit length or changes to capacity.
function ranges(day, booking, date) {
  const startDay = ordinal(date);
  return savedTimes(day, booking, date).flatMap(label => {
    const [from,to] = label.split(' – ');
    const start = minutes(from);
    if (start === 1440) return [];
    const end = to ? minutes(to) : start;
    return [{ start:startDay + start, end:startDay + (end === 1440 ? start : end + (end < start ? 1440 : 0)), date, label }];
  });
}

export function overlapWarnings(bookings, schedule, editingId) {
  const warnings = new Map(), byDate = new Map();
  const add = (item, reason) => {
    if (!warnings.has(item.date)) warnings.set(item.date,new Set());
    warnings.get(item.date).add(item.label + ' · ' + reason);
  };
  const nearby = date => [date-1440,date,date+1440];
  const clashes = (a,b) => a.start === b.start || (a.start < b.end && b.start < a.end);
  const original = editingId && bookings.find(b => b.id === editingId);
  for (const day of schedule) {
    const date = visitDate(day.date);
    if (!date) continue;
    const key = ordinal(date);
    for (const item of ranges(day,original || {},date)) {
      for (const k of nearby(key)) for (const prev of byDate.get(k) || []) {
        if (clashes(item,prev)) add(item,'Overlaps another visit in this booking');
      }
      if (!byDate.has(key)) byDate.set(key,[]);
      byDate.get(key).push(item);
    }
  }
  if (!byDate.size) return warnings;
  const relevant = new Set([...byDate.keys()].flatMap(nearby));
  const relevantDates = new Set([...relevant].map(key => new Date(key * 60000).toISOString().slice(0, 10)));
  for (const b of bookings) {
    if ((editingId && editingId === b.id) || ['done','cancelled','canceled'].includes(b.status)) continue;
    const check = (date, day) => {
      const key = ordinal(date);
      if (!relevant.has(key)) return;
      for (const other of ranges(day,b,date)) for (const k of nearby(key)) {
        for (const item of byDate.get(k) || []) if (clashes(item,other)) {
          add(item, (b.status === 'tentative' ? 'Overlaps one to confirm' : 'Overlaps') + ' · ' +
            (b.clientName || 'Client') + ' · ' + other.label);
        }
      }
    };
    if (Array.isArray(b.daySchedule) && b.daySchedule.length) {
      for (const [date,day] of explicitDays(b, relevantDates)) check(date,day);
    } else if (b.timeText || b.time || b.visitTimes) {
      const first = visitDate(b.startDate || b.date), last = visitDate(b.endDate) || first;
      if (first) {
        const firstKey = ordinal(first), lastKey = ordinal(last);
        for (const key of relevant) if (firstKey <= key && key <= lastKey) {
          check(new Date(key*60000).toISOString().slice(0,10),b);
        }
      }
    }
  }
  return warnings;
}
