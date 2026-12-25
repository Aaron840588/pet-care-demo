import { sortVisitSchedule } from './scheduleLogic.js';
import { getDateParts } from './dates.js';
import { visitDate } from './visitDays.js';
import { savedTimes, timeLine } from './visitTimes.js';

/**
 * Generate an RFC 5545 compliant .ics calendar file string.
 * Works with Google Calendar, Apple Calendar, Outlook, etc.
 */

// Dates stay calendar dates (YYYY-MM-DD → YYYYMMDD). They are never parsed as
// UTC or local times, so Manila (UTC+8) can't shift a visit by a day.
const icsDate = (value) => {
  const date = visitDate(value);
  return date ? date.replace(/-/g, '') : '';
};

const icsEscape = (str = '') =>
  String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');

// The day after a YYYY-MM-DD date as YYYYMMDD, so an all-day DTEND is exclusive.
const dayAfter = (value) => {
  const parts = getDateParts(visitDate(value));
  if (!parts) return '';
  const d = new Date(parts.y, parts.m - 1, parts.d + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

const getCalendarEvents = (booking) => {
  const id = booking.id || Date.now();
  const selectedDays = booking.daySchedule?.length > 0
    ? sortVisitSchedule(booking.daySchedule).filter(day => icsDate(day.date))
    : [];

  if (selectedDays.length > 0) {
    // UID per visit date, so removing one day never renames the others.
    return selectedDays.map((day) => {
      const date = visitDate(day.date);
      const times = savedTimes(day, booking, date);
      return {
        uid: `${id}-${icsDate(date)}@pet-care-demo`,
        startDate: icsDate(date),
        endDate: dayAfter(date),
        service: day.service || booking.service,
        time: timeLine(times),
      };
    });
  }

  const start = visitDate(booking.startDate || booking.date);
  const end = visitDate(booking.endDate) || start;
  if (!start || !end) return [];
  const times = savedTimes(booking, booking, start);
  return [{
    uid: `${id}@pet-care-demo`,
    startDate: icsDate(start),
    endDate: dayAfter(end < start ? start : end),
    service: booking.service,
    time: timeLine(times),
  }];
};

export function generateICS(booking, client) {
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const clientName = booking.clientName || 'Client';
  const notes = booking.notes || '';
  const address = client?.address || '';
  const pets = [].concat(client?.pets ?? []).map((p) => (typeof p === 'string' ? p : p?.name)).filter(Boolean).join(', ');
  const location = icsEscape(address);

  const eventLines = getCalendarEvents(booking).flatMap((event) => {
    const service = event.service?.split('|')[0] || 'Pet-sitting Visit';
    const summary = icsEscape(`${service} - ${clientName}`);
    const description = icsEscape(
      [
        `Client: ${clientName}`,
        pets ? `Pets: ${pets}` : '',
        event.time ? `Time: ${event.time}` : '',
        notes ? `Notes: ${notes}` : '',
      ].filter(Boolean).join('\n')
    );

    return [
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${event.startDate}`,
      `DTEND;VALUE=DATE:${event.endDate}`,
      `SUMMARY:${summary}`,
      location ? `LOCATION:${location}` : '',
      `DESCRIPTION:${description}`,
      'END:VEVENT',
    ].filter((line) => line !== '');
  });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Pet Care CRM//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...eventLines,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadICS(booking, client) {
  const ics = generateICS(booking, client);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${booking.clientName || 'booking'}_${visitDate(booking.startDate || booking.date) || 'dates'}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
