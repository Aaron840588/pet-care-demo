// Quick booking requests are ordinary tentative bookings with date-only days.
// No new booking fields: a new person's contact is kept in the notes.

const CONTACT = /^Contact: (.+)$/m;

export const sameName = (a, b) => {
  const clean = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return !!clean(a) && clean(a) === clean(b);
};

export function requestContact(notes) {
  return CONTACT.exec(String(notes || ''))?.[1].trim() || '';
}

export function requestBooking({ client, name, contact, note, days, requestId, startDate, endDate, total, discount }) {
  const counts = new Map();
  for (const day of days) counts.set(day.service, (counts.get(day.service) || 0) + 1);
  const service = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const lines = [!client && contact?.trim() && 'Contact: ' + contact.trim(), note?.trim()].filter(Boolean);
  return {
    clientId: client?.id || '',
    clientName: client?.name || String(name || '').trim(),
    startDate,
    endDate,
    status: 'tentative',
    notes: lines.join('\n'),
    discount,
    days: days.length,
    total: Math.round(total * 100) / 100,
    service,
    daySchedule: days.map(day => {
      const fields = { ...day };
      delete fields.time;
      return fields;
    }),
    extraPets: 0,
    dateOnly: true,
    sourceDraftId: requestId,
  };
}
