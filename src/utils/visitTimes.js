import { plannedCount, visitDate } from './visitDays.js';

// Local clock labels only. A time never creates a visit or changes a checklist key.
export const validClock = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function clockLabel(value) {
  if (!validClock(value)) return '';
  const h = Number(value.slice(0,2));
  return (h % 12 || 12) + value.slice(2) + (h < 12 ? ' AM' : ' PM');
}

export function setClock(day, index, value) {
  if (!Number.isInteger(index) || index < 0 || index >= 24 || (value !== '' && !validClock(value))) return day;
  if (!value && !day.visitTimes?.[index]) return day;
  const next = value ? { ...day } : setEnd(day, index, "");
  const times = Array.isArray(day.visitTimes) ? [...day.visitTimes] : [];
  while (times.length <= index) times.push('');
  times[index] = value;
  while (times.length && times.at(-1) === '') times.pop();
  if (times.length) next.visitTimes = times;
  else delete next.visitTimes;
  return next;
}

export function savedTimes(day, booking, date = visitDate(day?.date)) {
  const slots = Array.isArray(day?.visitTimes) ? day.visitTimes.map((value,i) => {
    const start = clockLabel(value), end = clockLabel(day.visitEnds?.[i]);
    return start && end ? start + ' – ' + end : start;
  }) : [];
  if (slots.some(Boolean)) {
    // Keep inactive slots in the editor and backups in case the service changes back.
    const { length } = plannedCount(day, booking || {}, date);
    if (!length || slots.length <= length) return slots;
    const active = slots.slice(0,length);
    return active.some(Boolean) ? active : [];
  }
  // Leave older free-text labels intact. Never guess which tick a range means.
  const legacy = day?.time || booking?.timeText;
  return !booking?.dateOnly && typeof legacy === 'string' && legacy.trim() ? [legacy.trim()] : [];
}

// Pad only explicit clock slots. A legacy free-text range belongs to the entire day.
export function displayTimes(times, day, booking, count, separateTimes) {
  const separate = separateTimes ?? (Array.isArray(day?.visitTimes) && day.visitTimes.some(validClock));
  if (!separate || !times?.length) return times;
  const length = count ?? (day ? plannedCount(day, booking || {}, visitDate(day.date)).length : 0);
  return length > 1 ? Array.from({length}, (_,i)=>times[i] || 'Date only') : times;
}

export function timeLine(times) {
  if (!times?.length) return '';
  return times.map((label,i) => label && (times.length > 1 ? 'Visit ' + (i+1) + ' · ' : '') + label)
    .filter(Boolean).join('    ');
}

// Keep free-text legacy labels together and after unambiguous clock times.
export function minutes(label) {
  const match = /^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)$/i.exec(label);
  if (!match) return validClock(label) ? Number(label.slice(0,2))*60 + Number(label.slice(3)) : 1440;
  return (Number(match[1])%12 + (match[3].toUpperCase() === 'PM' ? 12 : 0))*60 + Number(match[2] || 0);
}

export function timedVisits(rows) {
  const list = [];
  for (const {times, booking, name, tentative} of rows) {
    times?.forEach((label, index) => {
      if (label) list.push({ label, index, name:name || booking.clientName || 'Client',
        id:booking.id, tentative, order:minutes(label.split(' – ')[0]) });
    });
  }
  return list.sort((a,b) => a.order-b.order || a.name.localeCompare(b.name));
}

export function setEnd(day, index, value) {
  if (!Number.isInteger(index) || index < 0 || index >= 24 ||
    (value && (!validClock(value) || !validClock(day.visitTimes?.[index])))) return day;
  const next = { ...day };
  const ends = Array.isArray(day.visitEnds) ? [...day.visitEnds] : [];
  while (ends.length <= index) ends.push('');
  ends[index] = value;
  while (ends.length && !ends.at(-1)) ends.pop();
  if (ends.length) next.visitEnds = ends;
  else delete next.visitEnds;
  return next;
}

// Copy one day's times to every other day of the booking. Only slots with a time
// are copied, and only up to that day's own visit count, so a once-a-day date
// never gains a second slot. Other slots keep what they have.
export function copyTimes(days, date, booking) {
  const source = days.find(day => day.date === date);
  const slots = source ? plannedCount(source, booking || {}, date).length || 24 : 0;
  const times = (Array.isArray(source?.visitTimes) ? source.visitTimes : []).slice(0, slots);
  if (!times.some(validClock)) return { days, changed: 0, replaced: 0 };
  let changed = 0, replaced = 0;
  const next = days.map(day => {
    if (day === source) return day;
    const limit = plannedCount(day, booking || {}, day.date).length || times.length;
    let result = day, replaces = false;
    times.slice(0, limit).forEach((time, i) => {
      if (!validClock(time)) return;
      const end = validClock(source.visitEnds?.[i]) ? source.visitEnds[i] : '';
      const before = day.visitTimes?.[i] || '', beforeEnd = day.visitEnds?.[i] || '';
      if (before === time && beforeEnd === end) return;
      if (before) replaces = true;
      result = setEnd(setClock(result, i, time), i, end);
    });
    if (result !== day) changed++;
    if (replaces) replaced++;
    return result;
  });
  return { days: next, changed, replaced };
}

// Does a card on Today need its own line with the time? With two or more visits each
// button shows its clock time, and Up next shows the time of that visit. In every other
// case the time must be on the card, or the sitter cannot see it at all.
export const timesOnCard = (times, labels, visits, upNextLabel) =>
  !!times?.some(Boolean) && !upNextLabel && (visits < 2 || !labels?.some(Boolean));

// Cards on Today: earliest saved time first. Without a time they keep their A to Z order, after those.
const firstTime = row => Math.min(1440, ...(row.times || []).filter(Boolean).map(label => minutes(label.split(' – ')[0])));
export const byTime = rows => [...rows].sort((a, b) => firstTime(a) - firstTime(b));

// A stay where another day has a time but this one does not: show that day's time as a
// pointer, never as today's. The nearest earlier day first, then the next one.
export function otherDayTime(booking, date) {
  const days = Array.isArray(booking?.daySchedule) ? booking.daySchedule.filter(day => visitDate(day?.date)) : [];
  const label = day => savedTimes(day, booking).filter(Boolean).join(', ');
  if (!days.some(day => visitDate(day.date) === date) || days.some(day => visitDate(day.date) === date && label(day))) return null;
  const timed = days.filter(label).sort((a, b) => visitDate(a.date).localeCompare(visitDate(b.date)));
  const day = timed.findLast(row => visitDate(row.date) < date) || timed[0];
  return day ? { date: visitDate(day.date), label: label(day) } : null;
}

// The times a repeated or copied booking starts with. An older typed time is only taken
// over when it is one clear clock time on a day with one visit. Anything else is not guessed.
export function timesToCopy(day, booking, date = visitDate(day?.date)) {
  const { length } = plannedCount(day, booking || {}, date);
  let times = (Array.isArray(day?.visitTimes) ? day.visitTimes : []).slice(0, length || 24).map(time => validClock(time) ? time : '');
  let ends = day?.visitEnds;
  if (!times.some(Boolean)) {
    const label = length === 1 ? savedTimes({ ...day, visitTimes: [] }, booking, date)[0] : '';
    const at = label ? minutes(label) : 1440;
    if (at === 1440 || (at < 780 && !/m$/i.test(label))) return {}; // "10:00" can be morning or night
    times = [String(Math.floor(at / 60)).padStart(2, '0') + ':' + String(at % 60).padStart(2, '0')];
    ends = [];
  }
  return times.reduce((copy, time, i) => time ? setEnd(setClock(copy, i, time), i, validClock(ends?.[i]) ? ends[i] : '') : copy, {});
}

// An older typed time that could not be taken over, so the sitter is told what it was.
export function timeNotCopied(booking, days) {
  const left = booking.daySchedule?.length ? booking.daySchedule.filter(day => day && !timesToCopy(day, booking).visitTimes)
    : days.every(day => day.visitTimes) ? [] : [booking];
  return [...new Set(left.flatMap(day => savedTimes(day, booking)).filter(Boolean))].join(', ');
}

// The older typed time of a booking in one line. A day's own text wins over the booking's,
// as on Today. With different texts, `several` is shown.
export function typedTime(booking, several) {
  if (booking.dateOnly) return '';
  const days = booking.daySchedule?.length ? booking.daySchedule : [booking];
  const texts = new Set(days.map(day => String(day?.time || booking.timeText || '').trim()));
  return texts.size === 1 ? [...texts][0] : several;
}

// The sitter changed the older typed time of the whole booking. Days that only repeated the old
// one go blank, so they follow it. With different texts, a day keeps its own.
export function followTime(days, old) {
  const text = day => String(day.time || '').trim();
  const same = new Set(days.map(text)).size === 1, before = String(old || '').trim();
  return days.map(day => day.time && (same || text(day) === before) ? { ...day, time: '' } : day);
}
