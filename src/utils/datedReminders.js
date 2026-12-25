import { fmtShort } from './dates.js';
import { visitDate } from './visitDays.js';
import { offsetDate } from './visitPlanning.js';

// Reminders due today or earlier and not ticked, oldest first. Reminders without a date never come up here.
export function dueReminders(reminders, today) {
  return reminders.filter(row => !row.done && visitDate(row.date) && visitDate(row.date) <= today)
    .sort((a, b) => visitDate(a.date).localeCompare(visitDate(b.date)));
}

// Open before done, dated before undated. Everything else keeps its order.
export function sortReminders(reminders) {
  const rank = row => row.done ? '3' : visitDate(row.date) ? '1' + visitDate(row.date) : '2';
  return [...reminders].sort((a, b) => rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0);
}

export function dateLabel(value, today) {
  const date = visitDate(value);
  if (!date) return '';
  if (date === today) return 'Today';
  if (date === offsetDate(today, 1)) return 'Tomorrow';
  return date < today ? `Late · ${fmtShort(date)}` : fmtShort(date);
}
