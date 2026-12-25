import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { getFirestore, serverTimestamp, Timestamp } from 'firebase/firestore';
import {
  COLLECTION_KEYS, makeBackup, parseBackup, planRestore, readCloud, readRestoreTargets, restoreMissing,
} from './backup.js';
import { checkDownload } from './backupCheck.js';

// Same flow as Settings: export = readCloud + makeBackup; restore = parseBackup,
// readRestoreTargets, planRestore, then restoreMissing. Firestore is replaced by
// an in-memory store so every write can be checked. Document refs are real.
const db = getFirestore(initializeApp({ projectId: 'demo-backup-roundtrip' }, 'backup-roundtrip'));

class FakeCloud {
  constructor(records = {}) {
    this.store = new Map();
    this.reads = [];
    for (const key of COLLECTION_KEYS) {
      for (const { id, ...fields } of records[key] || []) this.store.set(`${key}/${id}`, fields);
    }
  }

  fetch = async key => {
    this.reads.push(key);
    const docs = [...this.store].filter(([path]) => path.startsWith(key + '/'))
      .map(([path, fields]) => ({ id: path.slice(key.length + 1), data: () => ({ ...fields }) }));
    return { metadata: { fromCache: false, hasPendingWrites: false }, docs };
  };

  transact = async (_db, work) => {
    const writes = [];
    const result = await work({
      get: async ref => ({ ref, exists: () => this.store.has(ref.path) }),
      set: (ref, fields) => writes.push([ref.path, fields]),
    });
    for (const [path, fields] of writes) this.store.set(path, fields);
    return result;
  };

  // What Firestore does when the write reaches the server.
  settle = (now = ts(1766062800)) => {
    for (const fields of this.store.values()) {
      if (fields.createdAt?.isEqual?.(serverTimestamp())) fields.createdAt = now;
    }
  };

  rows(key) {
    return [...this.store].filter(([path]) => path.startsWith(key + '/'))
      .map(([path, fields]) => ({ ...fields, id: path.slice(key.length + 1) }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}

const exportFrom = async (cloud, services) => makeBackup(await readCloud(db, cloud.fetch), services);

async function restoreInto(cloud, text, services) {
  const data = parseBackup(text);
  const plan = planRestore(data, await readRestoreTargets(db, data, cloud.fetch), services);
  const added = await restoreMissing(db, plan.records, cloud.transact);
  return { plan, added };
}

const byId = rows => [...rows].sort((a, b) => a.id.localeCompare(b.id));
const bulk = (prefix, n, make) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${String(i).padStart(4, '0')}`, ...make(i) }));
const ts = (seconds, nanoseconds = 0) => new Timestamp(seconds, nanoseconds);
const photo = 'data:image/webp;base64,' + 'UklGRh4AAABXRUJQVlA4'.repeat(4000);

// The sitter's real record shapes, including older ones from before createdAt and
// before the current date fields.
function sampleRecords() {
  return {
    clients: [
      { id: 'draft-1a2b', name: 'María Santos', pets: ['Coco', { name: 'Ñoño', type: 'Cat', medications: [{ id: 'm1', name: 'Insulin' }] }],
        keyStatus: 'received', keyStatusHistory: [{ status: 'received', changedAt: '2026-11-02' }], createdAt: ts(1764547200, 123456789) },
      { id: 'legacyClient01', name: 'Old Client', pets: ['Mingming'] },
      ...bulk('c', 520, i => ({ name: `Client ${i}`, pets: [], createdAt: ts(1700000000 + i) })),
    ],
    bookings: [
      { id: 'bk-multi', clientId: 'draft-1a2b', clientName: 'María Santos', startDate: '2026-12-30', endDate: '2027-01-01', status: 'confirmed',
        daySchedule: [{ date: '2026-12-30', service: 'Twice-a-day Visit|500', visitTimes: ['08:15','18:45'], visitEnds: ['09:15'], extraPets: 1, discounts: { service: { amount: 50, label: 'Loyal' } }, done: true },
          { date: '2027-01-01', service: 'Overnight|1200', extraPets: 1 }], total: 2150, createdAt: ts(1766000000, 5) },
      { id: 'bk-legacy', clientName: 'Old Client', date: '2020-3-2', service: 'Visit|300', days: 1, total: '300' },
      ...bulk('b', 610, i => ({ startDate: `2025-${String((i % 12) + 1).padStart(2, '0')}-01`, total: 500, createdAt: ts(1735689600 + i) })),
    ],
    invoices: [
      { id: 'inv-errand', clientId: 'draft-1a2b', toName: 'María Santos', dateSaved: '2026-12-18', total: 2995.5, paid: 1000, tip: 200,
        lineItems: [{ id: 'li_1', customName: 'Twice-a-day Visit', customRate: '500', days: 3, discountMode: 'total_flat', discountValue: 50 },
          { id: 'li_2', customName: 'Pet food run', isErrand: true, amount: 1545.5, items: [{ title: 'Royal Canin ₱', amount: 1545.5, note: '' }] }],
        createdAt: ts(1766016000, 999999999) },
      { id: 'inv-undated', toName: 'Old Client', total: '300', paid: '300' },
      ...bulk('i', 640, i => ({ toName: `Client ${i}`, total: 100 + i, paid: i % 2 ? 100 + i : 0, tip: i % 5, dateSaved: '2024-01-15', createdAt: ts(1705276800 + i) })),
    ],
    reminders: [
      { id: 'r-old', text: 'Buy litter 🐾', done: true },
      ...bulk('r', 505, i => ({ text: `Reminder ${i}`, done: Boolean(i % 2), createdAt: ts(1760000000 + i) })),
    ],
    errands: [
      { id: 'e-billed', title: 'Various Errands', clientId: null, amount: 0, items: [], status: 'done', isBilled: true },
      ...bulk('e', 503, i => ({ title: `Errand ${i}`, clientId: 'draft-1a2b', amount: i, items: [{ title: 'Item', note: '', amount: i }], status: 'pending', createdAt: ts(1762000000 + i) })),
    ],
    ownPets: [
      { id: 'pet-biscuit', nextMedicationDate: '2027-01-03', medicationName: 'Example', name: 'Biscuit', type: 'Cat', photo, isSick: false, vaccinesUpdated: true, createdAt: ts(1600000000, 1) },
      { id: 'pet-undated', name: 'Old Cat', type: 'Pet' },
      ...bulk('p', 501, i => ({ name: `Pet ${i}`, type: 'Cat', createdAt: ts(1650000000 + i) })),
    ],
    donations: [
      { id: 'd-string', amount: '500', petId: 'pet-biscuit', dateRecorded: '2025-06-01' },
      ...bulk('d', 502, i => ({ amount: 50 + i, dateRecorded: '2025-07-01', createdAt: ts(1751328000 + i) })),
    ],
  };
}

const services = [{ id: 's1', name: 'Twice-a-day Visit', price: 500 }, { id: 's2', name: 'Overnight', price: 1200 }];

test('export then restore into an empty account brings back every record in all seven collections exactly', async () => {
  const records = sampleRecords();
  const text = await exportFrom(new FakeCloud(records), services);
  const empty = new FakeCloud();
  const { plan, added } = await restoreInto(empty, text, []);
  const total = COLLECTION_KEYS.reduce((sum, key) => sum + records[key].length, 0);
  assert.ok(COLLECTION_KEYS.every(key => records[key].length > 500));
  assert.equal(plan.skipped, 0);
  assert.equal(added, total);
  assert.deepEqual(plan.services, services);
  for (const key of COLLECTION_KEYS) {
    const dated = records[key].filter(row => row.createdAt);
    assert.deepEqual(empty.rows(key).filter(row => dated.some(d => d.id === row.id)), byId(dated), key);
  }
});

test('createdAt survives exactly, to the nanosecond, and only undated records get a new one', async () => {
  const records = sampleRecords();
  const cloud = new FakeCloud();
  await restoreInto(cloud, await exportFrom(new FakeCloud(records), services), services);
  const invoice = cloud.store.get('invoices/inv-errand');
  assert.ok(invoice.createdAt instanceof Timestamp);
  assert.ok(invoice.createdAt.isEqual(ts(1766016000, 999999999)));
  assert.ok(cloud.store.get('ownPets/pet-biscuit').createdAt.isEqual(ts(1600000000, 1)));
  const undated = ['clients/legacyClient01', 'bookings/bk-legacy', 'invoices/inv-undated', 'reminders/r-old',
    'errands/e-billed', 'ownPets/pet-undated', 'donations/d-string'];
  for (const path of undated) {
    const { createdAt, ...rest } = cloud.store.get(path);
    assert.ok(createdAt.isEqual(serverTimestamp()), path);
    const [key, id] = path.split('/');
    const { id: _id, ...original } = records[key].find(row => row.id === id);
    assert.deepEqual(rest, original, path);
  }
});

test('older and undated records keep their exact stored fields', async () => {
  const records = sampleRecords();
  const data = parseBackup(await exportFrom(new FakeCloud(records), services));
  const find = (key, id) => data[key].find(row => row.id === id);
  // Unpadded legacy date, string money and missing dates are not "fixed" on export.
  assert.deepEqual(find('bookings', 'bk-legacy'), records.bookings[1]);
  assert.equal(find('bookings', 'bk-legacy').date, '2020-3-2');
  assert.deepEqual(find('invoices', 'inv-undated'), { id: 'inv-undated', toName: 'Old Client', total: '300', paid: '300' });
  assert.equal(find('donations', 'd-string').amount, '500');
  assert.deepEqual(find('clients', 'draft-1a2b').pets, records.clients[0].pets);
  assert.equal(find('ownPets', 'pet-biscuit').photo, photo);
  assert.deepEqual(find('invoices', 'inv-errand').lineItems, records.invoices[0].lineItems);
  assert.deepEqual(find('bookings', 'bk-multi').daySchedule, records.bookings[0].daySchedule);
  assert.equal(find('errands', 'e-billed').clientId, null);
});

test('restore only adds missing records and never overwrites or deletes', async () => {
  const records = sampleRecords();
  const text = await exportFrom(new FakeCloud(records), services);
  const current = new FakeCloud({
    invoices: [{ id: 'inv-errand', toName: 'María Santos', total: 2995.5, paid: 2995.5, tip: 500 }],
    clients: [{ id: 'draft-1a2b', name: 'María S. (edited)', pets: [] }, { id: 'new-after-backup', name: 'New Client' }],
    reminders: records.reminders.slice(0, 100),
  });
  const before = new Map(current.store);
  const { plan, added } = await restoreInto(current, text, [{ id: 's1', name: 'Twice-a-day Visit', price: 650 }]);
  const total = COLLECTION_KEYS.reduce((sum, key) => sum + records[key].length, 0);
  assert.equal(plan.skipped, 102);
  assert.equal(added, total - 102);
  for (const [path, fields] of before) assert.equal(current.store.get(path), fields, path);
  assert.equal(current.store.get('invoices/inv-errand').paid, 2995.5);
  assert.equal(current.store.get('clients/draft-1a2b').name, 'María S. (edited)');
  assert.ok(current.store.has('clients/new-after-backup'));
  // The sitter's current price for an existing service ID wins; only missing services are offered.
  assert.deepEqual(plan.services, [{ id: 's2', name: 'Overnight', price: 1200 }]);
  assert.equal(current.rows('reminders').length, records.reminders.length);
});

test('restoring the same file twice adds nothing the second time', async () => {
  const text = await exportFrom(new FakeCloud(sampleRecords()), services);
  const cloud = new FakeCloud();
  await restoreInto(cloud, text, []);
  const size = cloud.store.size;
  const again = await restoreInto(cloud, text, services);
  assert.equal(again.added, 0);
  assert.equal(again.plan.records.length, 0);
  assert.equal(again.plan.skipped, size);
  assert.deepEqual(again.plan.services, []);
  assert.equal(cloud.store.size, size);
});

test('a second backup of a restored account matches the first one record for record', async () => {
  const records = sampleRecords();
  const first = parseBackup(await exportFrom(new FakeCloud(records), services));
  const restored = new FakeCloud();
  await restoreInto(restored, JSON.stringify(first), []);
  restored.settle();
  const second = parseBackup(await exportFrom(restored, services));
  for (const key of COLLECTION_KEYS) {
    const strip = rows => byId(rows).map(({ createdAt: _createdAt, ...rest }) => rest);
    assert.deepEqual(strip(second[key]), strip(first[key]), key);
    assert.ok(second[key].every(row => row.createdAt instanceof Timestamp), key);
    const firstDated = first[key].filter(row => row.createdAt);
    for (const row of firstDated) {
      assert.ok(second[key].find(r => r.id === row.id).createdAt.isEqual(row.createdAt), key + '/' + row.id);
    }
  }
});

test('backup file check counts every record in each collection', async () => {
  const records = sampleRecords();
  const text = await exportFrom(new FakeCloud(records), services);
  const result = await checkDownload(new Blob([text]), null);
  for (const key of COLLECTION_KEYS) assert.equal(result.counts[key], records[key].length, key);
  assert.equal(result.services, services.length);
  assert.equal(result.total, COLLECTION_KEYS.reduce((sum, key) => sum + records[key].length, 0));
  const file = JSON.parse(text);
  assert.equal(file.version, 2);
  assert.ok(!Number.isNaN(Date.parse(file.exportedAt)));
  assert.deepEqual(file.services, services);
});

test('export reads all seven collections; restore only reads the ones the file fills', async () => {
  const source = new FakeCloud(sampleRecords());
  await exportFrom(source, services);
  assert.deepEqual([...source.reads].sort(), [...COLLECTION_KEYS].sort());
  const partial = parseBackup(makeBackup({
    ...Object.fromEntries(COLLECTION_KEYS.map(key => [key, []])),
    donations: [{ id: 'd1', amount: 10 }], ownPets: [{ id: 'p1', name: 'Biscuit' }],
  }, []));
  const target = new FakeCloud({ donations: [{ id: 'd1', amount: 99 }] });
  const current = await readRestoreTargets(db, partial, target.fetch);
  assert.deepEqual([...target.reads].sort(), ['donations', 'ownPets']);
  assert.deepEqual(Object.keys(current).sort(), [...COLLECTION_KEYS].sort());
  const plan = planRestore(partial, current, []);
  assert.deepEqual(plan.records, [{ key: 'ownPets', id: 'p1', fields: { name: 'Biscuit' } }]);
  assert.equal(plan.skipped, 1);
});

test('older backup files with plain createdAt maps restore as real timestamps', async () => {
  const legacy = JSON.stringify({
    ...Object.fromEntries(COLLECTION_KEYS.map(key => [key, []])), services: [],
    invoices: [{ id: 'old', total: 100, createdAt: { seconds: 1600000000, nanoseconds: 42 } }],
    bookings: [{ id: 'b', startDate: '2021-01-01', daySchedule: [{ date: '2021-01-01', createdAt: { seconds: 5 } }] }],
  });
  const cloud = new FakeCloud();
  const { added } = await restoreInto(cloud, legacy, []);
  assert.equal(added, 2);
  assert.ok(cloud.store.get('invoices/old').createdAt.isEqual(ts(1600000000, 42)));
  assert.ok(cloud.store.get('bookings/b').daySchedule[0].createdAt.isEqual(ts(5)));
  await assert.rejects(restoreInto(new FakeCloud(), legacy.replace('1600000000', '1.5'), []));
});
