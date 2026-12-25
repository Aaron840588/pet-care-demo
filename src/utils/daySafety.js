import { reportSlots, reportState } from './reportQueue.js';
import { minutes, validClock } from './visitTimes.js';
import { visitDay } from './visitDays.js';

const ordered = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0))
  : value;

export function sameRequest(original, current) {
  if (!original || !current || original.clientId || current.clientId) return false;
  const fields = ['status', 'clientName', 'notes', 'date', 'startDate', 'endDate', 'daySchedule',
    'service', 'discount', 'extraPets', 'total', 'timeText', 'dateOnly', 'sourceDraftId', 'visitChecks'];
  return fields.every(field => JSON.stringify(original[field], ordered) === JSON.stringify(current[field], ordered));
}

export function hasBookingHistory(booking, invoices, owner, storage) {
  if (Object.keys(booking.visitChecks || {}).length || invoices.some(i => i.bookingId === booking.id)) return true;
  const prefix = JSON.stringify(['pc-report', owner]).slice(0, -1) + ',';
  try {
    // Only an accessible, fully scanned history can establish no prior reports.
    const count = storage?.length;
    if (!Number.isSafeInteger(count) || count < 0) return true;
    for (let i = 0; i < count; i++) {
      const key = storage.key(i);
      if (typeof key !== 'string') return true;
      if (key.startsWith(prefix) && JSON.parse(key)[3] === booking.id) return true;
    }
  } catch {
    return true;
  }
  return false;
}

export function bookingPatch(original, updates) {
  const patch = { ...updates };
  delete patch.id;
  delete patch.createdAt;
  if ('clientId' in patch) {
    if (!original || !patch.clientId || (original.clientId && original.clientId !== patch.clientId)) {
      throw new Error('Use a separate booking for a different client');
    }
    if (original.clientId) {
      delete patch.clientId;
      // Avoid overwriting another session's client name with stale form data.
      delete patch.clientName;
    }
  }
  return patch;
}

export function messageKey(owner, draft) {
  const { invoice, booking, date, index } = draft;
  return JSON.stringify(['pc-message-v1', owner, ...(invoice
    ? ['payment', invoice.id, invoice.clientId, invoice.toName, invoice.total, invoice.paid, invoice.tip, invoice.paymentRevision]
    : ['visit', booking.clientId || booking.clientName, booking.id, date, index ?? 'day'])]);
}

export function tickTimes(booking, date, times) {
  const day = visitDay(booking, date);
  return !day?.conflictingCount && Array.isArray(day?.visitTimes) && day.visitTimes.some(validClock) ? times : [];
}

export function reviewDay(owner, bookings, date, storage) {
  const rows = [];
  for (const booking of bookings) {
    for (const slot of reportSlots(owner, booking, date)) {
      const visit = booking.status !== 'done' && !slot.done;
      const report = reportState(slot, storage) !== 'sent';
      if (visit || report) rows.push({ ...slot, visit, report });
    }
  }
  return rows;
}

// Wrap up: visits not ticked come first, then reports, both by time.
export const visitsFirst = rows => {
  const at = row => minutes(row.time.split(' – ')[0]);
  return [...rows].sort((a, b) => b.visit - a.visit || at(a) - at(b));
};

// Keep the submitted revision separate until the server confirms its document ID.
// `date` and `dates` (by pending id) are left out while unused, so a draft
// without a date looks the same as in older versions.
export function changeReminder(state, action) {
  const pending = { ...state.pending };
  const dates = { ...state.dates };
  const next = (text, date) => ({ text, pending, ...(date && { date }), ...(Object.keys(dates).length && { dates }) });
  if (action.type === 'submit') {
    if (state.text !== action.text) throw new Error('Reminder changed in another tab');
    pending[action.id] = state.text;
    if (state.date) dates[action.id] = state.date;
    return next('');
  }
  if (action.type === 'edit') {
    if (state.text !== action.previous) throw new Error('Reminder changed in another tab');
    return next(action.text, state.date);
  }
  if (action.type === 'date') return next(state.text, action.date);
  if (action.type === 'recover' && !state.text && pending[action.id]) {
    const text = pending[action.id], date = dates[action.id];
    delete pending[action.id];
    delete dates[action.id];
    return next(text, date);
  }
  if (action.type === 'confirmed') {
    for (const id of action.ids) { delete pending[id]; delete dates[id]; }
  }
  return next(state.text, state.date);
}

export function sameBookingEdit(original, current, patch) {
  if (!original || !current) return false;
  return ['clientId', 'total', 'daySchedule', 'service', 'discount', 'date', 'startDate', 'endDate',
    'extraPets', 'extraVisit', 'distance', 'specialNeeds', ...Object.keys(patch)]
    .every(key => JSON.stringify(original[key], ordered) === JSON.stringify(current[key], ordered));
}
