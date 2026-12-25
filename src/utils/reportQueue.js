import { visitDay } from './visitDays.js';
import { plannedCount, visitKey } from './visitProgress.js';
import { savedTimes, validClock } from './visitTimes.js';
import { visitDate } from './visitDays.js';
import { generateDateRange } from './dates.js';
import { offsetDate } from './visitPlanning.js';

export const reportKey = (owner, date, id, index) =>
  JSON.stringify(index ? ['pc-report', owner, date, id, index] : ['pc-report', owner, date, id]);

export function reportSlots(owner, booking, date) {
  const day = visitDay(booking,date);
  if (!day) return [];
  const count = day.conflictingCount ? 0 : plannedCount(day,booking,date).length;
  const times = savedTimes(day,booking,date);
  return Array.from({length:count || 1}, (_,i) => ({
    booking, date, index:count ? i+1 : 0, count,
    key:reportKey(owner,date,booking.id,count ? i+1 : 0),
    legacy:reportKey(owner,date,booking.id),
    done:count > 0 && booking.visitChecks?.[visitKey(date,i+1)] === true,
    time:count && (count === 1 || validClock(day.visitTimes?.[i])) && times[i] || '',
  }));
}

export function reportState(slot, storage) {
  const value = storage.getItem(slot.key);
  if (value != null) return value === '1' ? 'sent' : 'unchecked';
  if (storage.getItem(slot.legacy) !== '1') return 'unchecked';
  return slot.count > 1 ? 'day-marked' : 'sent';
}

// The report the big Report button opens: of the visit the sitter just finished, as long as that one is
// not marked sent. Otherwise the visit that is next, or the first one still open.
export function reportToOpen(slots, state, nextIndex, justDone) {
  const open = slots.filter(slot => state(slot) !== 'sent');
  return open.find(slot => slot.done && slot.index === justDone) || open.filter(slot => slot.done).pop() || open.find(slot => slot.index === nextIndex)
    || open.find(slot => state(slot) === 'unchecked') || open[0]
    || slots.find(slot => slot.index === nextIndex) || slots[0];
}

// Only list real visit dates. An unchecked entry means unknown, never proof
// of a missed visit or an instruction to send a second report.
export function reportWeek(bookings, today, page = 0) {
  const lastDate = offsetDate(today, -1 - page * 7);
  const firstDate = offsetDate(lastDate, -6);
  const seen = new Set();
  const rows = [];
  for (const booking of bookings) {
    if (['tentative', 'cancelled', 'canceled'].includes(booking.status)) continue;
    const start = visitDate(booking.startDate || booking.date);
    const end = visitDate(booking.endDate) || start;
    const dates = booking.daySchedule?.length ? booking.daySchedule.map(day => visitDate(day?.date))
      : start && start <= lastDate && end >= firstDate
        ? generateDateRange(start < firstDate ? firstDate : start, end > lastDate ? lastDate : end) : [];
    for (const date of dates) {
      if (!date || date < firstDate || date > lastDate) continue;
      const key = JSON.stringify([booking.id, date]);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ booking, date, key });
    }
  }
  return { firstDate, lastDate, rows: rows.sort((a,b) => b.date.localeCompare(a.date)) };
}
