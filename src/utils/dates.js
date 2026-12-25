/**
 * Date utilities — all use LOCAL date parts to avoid UTC timezone bugs.
 * Philippines is UTC+8: using toISOString() for calendar dates can shift a day.
 */

const parseYMD = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(dateStr.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (d > 28 && new Date(Date.UTC(y, m, 0)).getUTCDate() < d) return null;
  return { y, m, d };
};

export const todayLocalStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getDateParts = (dateStr) => parseYMD(dateStr);

export const dateSortValue = (dateStr) => {
  const parts = parseYMD(dateStr);
  if (!parts) return 0;
  const time = new Date(parts.y, parts.m - 1, parts.d).getTime();
  return Number.isNaN(time) ? 0 : time;
};

export const generateDateRange = (startDate, endDate, maxDays = 120) => {
  const startParts = parseYMD(startDate);
  const endParts = parseYMD(endDate);
  if (!startParts || !endParts) return [];

  const start = new Date(startParts.y, startParts.m - 1, startParts.d);
  const end = new Date(endParts.y, endParts.m - 1, endParts.d);
  if (end < start) return [];

  const dates = [];
  const curr = new Date(start);

  while (curr <= end && dates.length < maxDays) {
    const y = curr.getFullYear();
    const m = String(curr.getMonth() + 1).padStart(2, '0');
    const d = String(curr.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    curr.setDate(curr.getDate() + 1);
  }

  return dates;
};

const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const normalizedDate = (value) => {
  const parts = parseYMD(value);
  if (!parts) return '';
  return `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
};

export const fmtDate = (dateStr) => {
  const parts = parseYMD(dateStr);
  if (!parts) return '—';

  return `${LONG_MONTHS[parts.m - 1]} ${parts.d}, ${parts.y}`;
};

export const fmtShort = (dateStr) => {
  const parts = parseYMD(dateStr);
  if (!parts) return '';

  return `${LONG_MONTHS[parts.m - 1]} ${parts.d}`;
};

export const fmtDayLabel = (dateStr) => {
  const parts = parseYMD(dateStr);
  if (!parts) return '';

  const date = new Date(parts.y, parts.m - 1, parts.d);
  const dayOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parts.m - 1];
  return `${month} ${parts.d} ${dayOfWeek}`;
};

export const fmtGcash = (num) => {
  const n = (num || '').replace(/\D/g, '');
  if (n.length === 11) return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
  return num;
};

// Normalize only the in-memory copy. Keep exact stored fields for backups.
export function calendarDate(value) {
  if (typeof value !== 'string') return '';
  const parts = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!parts) return '';
  const month = Number(parts[2]), day = Number(parts[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  if (day > 28 && new Date(Date.UTC(Number(parts[1]), month, 0)).getUTCDate() < day) return '';
  return parts[1] + '-' + parts[2].padStart(2, '0') + '-' + parts[3].padStart(2, '0');
}

export function bookingForDisplay(booking) {
  let result = booking;
  for (const field of ['date', 'startDate', 'endDate']) {
    const value = booking[field];
    if (typeof value !== 'string' || value.length === 10) continue;
    const normalized = normalizedDate(value);
    if (normalized) result = { ...result, [field]: normalized };
  }
  const days = booking.daySchedule;
  if (Array.isArray(days) && days.some(d => typeof d?.date === 'string' && d.date.length !== 10)) {
    const nextDays = days.map(d => {
      const date = normalizedDate(d?.date);
      return date && date !== d.date ? { ...d, date } : d;
    });
    if (nextDays.some((d, i) => d !== days[i])) {
      result = { ...result, daySchedule: nextDays };
    }
  }
  return result;
}
