import { getDateParts } from './dates.js';

export const KEY_STATUS_ORDER = ['pending', 'received', 'returned'];

export const getKeyStatus = (client) => client?.keyStatus || 'none';

export const getKeyStatusCounts = (clients = []) => (
  KEY_STATUS_ORDER.reduce((counts, status) => {
    counts[status] = clients.filter((client) => getKeyStatus(client) === status).length;
    return counts;
  }, {})
);

export const filterKeyClientsByStatus = (clients = [], status = null) => (
  clients.filter((client) => {
    const currentStatus = getKeyStatus(client);
    if (currentStatus === 'none') return false;
    return status ? currentStatus === status : true;
  })
);

export const getOrderedKeyClients = (clients = [], status = null) => {
  const activeClients = filterKeyClientsByStatus(clients, status);
  if (status) return activeClients;

  return KEY_STATUS_ORDER.flatMap((currentStatus) => (
    activeClients.filter((client) => getKeyStatus(client) === currentStatus)
  ));
};

// Taking a held key off the tracker, or back to pending, needs a confirm.
export const keyChangeNeedsConfirm = (current = 'none', next) => {
  const from = current || 'none';
  if (from === next) return false;
  if (next === 'none') return from !== 'none';
  return next === 'pending' && from === 'received';
};

// Never drop the received date: only a new receipt replaces it.
export const nextKeyDate = (client, next, today) => {
  const from = getKeyStatus(client);
  if (next === 'received' && from !== 'received') return today;
  return client?.keyDate ?? null;
};

const DAY_OPTIONS = { month: 'short', day: 'numeric', year: 'numeric' };

// Key history is date-only. Show YYYY-MM-DD as that calendar day and older
// timestamps (ISO text, Firestore Timestamp, millis) as their local date.
export const fmtKeyDate = (value) => {
  if (!value) return null;
  let date;
  const trimmed = typeof value === 'string' ? value.trim() : '';
  const ymd = trimmed && /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (ymd) {
    const parts = getDateParts(trimmed);
    if (!parts) return null;
    date = new Date(parts.y, parts.m - 1, parts.d);
  } else if (trimmed && /^\d{4}-\d{1,2}-\d{1,2}(?:T|$)/.test(trimmed) && !getDateParts(trimmed)) {
    return null;
  } else if (typeof value?.toDate === 'function') date = value.toDate();
  else if (typeof value === 'object' && Number.isFinite(value?.seconds)) date = new Date(value.seconds * 1000);
  else date = new Date(value);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-PH', DAY_OPTIONS);
};
