import {
  collection, doc, getDocsFromServer, runTransaction, serverTimestamp, Timestamp,
} from '../firebase.js';

export const COLLECTION_KEYS = ['clients', 'bookings', 'invoices', 'reminders', 'errands', 'ownPets', 'donations'];

export function snapshotRows(snapshot) {
  return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
}

// Never fall back to a partial offline cache for a backup or a restore preview.
async function readCollections(db, keys, fetchCollection = key => getDocsFromServer(collection(db, key))) {
  const pairs = await Promise.all(keys.map(async key => {
    const snap = await fetchCollection(key);
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
      throw new Error('Wait for changes to sync and try again.');
    }
    return [key, snapshotRows(snap)];
  }));
  return Object.fromEntries(pairs);
}

export function readCloud(db, fetchCollection) {
  return readCollections(db, COLLECTION_KEYS, fetchCollection);
}

// Empty lists cannot add anything in a missing-only restore. Export always
// uses readCloud directly and never depends on which screens have been opened.
export async function readRestoreTargets(db, data, fetchCollection) {
  const keys = COLLECTION_KEYS.filter(key => data[key].length > 0);
  const current = await readCollections(db, keys, fetchCollection);
  return Object.fromEntries(COLLECTION_KEYS.map(key => [key, current[key] ?? []]));
}

export function makeBackup(records, services) {
  return JSON.stringify({
    version: 2, exportedAt: new Date().toISOString(), services, ...records,
  });
}

const validText = value => typeof value === 'string' && value.trim().length > 0;
const numeric = value => typeof value === 'number' ? Number.isFinite(value)
  : validText(value) && Number.isFinite(Number(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);

// Records are restored exactly as they were exported, so a backup must never
// be refused because one old record looks odd (paid: '', no total, an undated
// booking, pets saved as text...). Those rows only need a usable, unique id.
// Services are kept in this device's settings and still have to be valid.
const validService = r => validText(r.name) && numeric(r.price) && Number(r.price) >= 0;

function revive(key, value) {
  if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid field.');
  if (object(value) && (value.type === 'firestore/timestamp/1.0'
    || (key === 'createdAt' && 'seconds' in value))) {
    const { seconds, nanoseconds = 0 } = value;
    if (!Number.isInteger(seconds) || !Number.isInteger(nanoseconds)) throw new Error('Invalid timestamp.');
    return new Timestamp(seconds, nanoseconds);
  }
  return value;
}

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text, revive);
  } catch {
    throw new Error('Invalid backup file or timestamp.');
  }
  if (!object(data) || ('version' in data && data.version !== 2) || data.demo) {
    throw new Error('Unsupported backup file.');
  }
  for (const key of [...COLLECTION_KEYS, 'services']) {
    const rows = data[key];
    if (!Array.isArray(rows)) throw new Error(`Missing or invalid ${key} list.`);
    const seen = new Set();
    for (const row of rows) {
      const id = object(row) ? row.id : undefined;
      if (!validText(id) || /\/|^\.{1,2}$|^__.*__$/.test(id)
        || new TextEncoder().encode(id).length > 1500 || seen.has(id)
        || (key === 'services' && !validService(row))) {
        throw new Error(`Invalid or duplicate record in ${key}.`);
      }
      seen.add(id);
    }
  }
  return data;
}

export function missingRows(rows, current) {
  const ids = new Set(current.map(row => row.id));
  return rows.filter(row => !ids.has(row.id));
}

// The full service list after a restore: only missing services are added at the
// end; existing IDs keep their current name and price and nothing is removed.
export function mergeServices(current, restored) {
  const ids = new Set(current.map(row => String(row.id)));
  return [...current, ...restored.filter(row => !ids.has(String(row.id)))];
}

export function planRestore(data, current, services) {
  const records = [];
  let skipped = 0;
  for (const key of COLLECTION_KEYS) {
    const missing = missingRows(data[key], current[key]);
    skipped += data[key].length - missing.length;
    for (const { id, ...fields } of missing) records.push({ key, id, fields });
  }
  return { records, skipped, services: missingRows(data.services, services) };
}

// Small transactions bound memory for pet photos. Read all IDs before writing
// so Firestore retries if another device creates a record after the preview.
export async function restoreMissing(db, records, transact = runTransaction) {
  let added = 0;
  for (let i = 0; i < records.length; i += 8) {
    const chunk = records.slice(i, i + 8);
    added += await transact(db, async tx => {
      const snapshots = await Promise.all(chunk.map(({ key, id }) => tx.get(doc(db, key, id))));
      let count = 0;
      snapshots.forEach((snap, index) => {
        if (snap.exists()) return;
        const { fields } = chunk[index];
        tx.set(snap.ref, { ...fields, createdAt: fields.createdAt ?? serverTimestamp() });
        count++;
      });
      return count;
    });
  }
  return added;
}
