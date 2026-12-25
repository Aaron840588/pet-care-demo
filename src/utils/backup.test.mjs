import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { getFirestore, Timestamp } from 'firebase/firestore';
import {
  COLLECTION_KEYS, makeBackup, mergeServices, parseBackup, planRestore, readCloud, restoreMissing,
} from './backup.js';
import { groupByMonth, summarizeInvoices, invoiceForm, invoiceChanges, topClients } from './earnings.js';
import { checkDownload, fingerprint, reminderDue } from './backupCheck.js';
import { paymentMatches } from './visitProgress.js';

test('verification distinguishes an exact download, changed data, legacy files and invalid JSON', async () => {
  const data = { ...empty(), invoices: rows(603, { total: 123 }), services: [] };
  const file = new Blob([makeBackup(data, [])]);
  const latest = { digest: await fingerprint(file) };
  const result = await checkDownload(file, latest);
  assert.equal(result.total, 603);
  assert.equal(result.counts.invoices, 603);
  assert.equal(result.matches, true);
  data.invoices[602].total = 124;
  const changed = new Blob([JSON.stringify(data)]);
  assert.equal((await checkDownload(changed, latest)).matches, false);
  assert.equal((await checkDownload(changed, null)).matches, null);
  await assert.rejects(checkDownload(new Blob(['{']), latest));
});

test('backup reminder appears after one week or with no export on this device', () => {
  assert.equal(reminderDue(null), true);
  assert.equal(reminderDue({ exported: 'invalid', verified: true }), true);
  assert.equal(reminderDue({ exported: 100 }, 100 + 6 * 86400000), false);
  assert.equal(reminderDue({ exported: 100 }, 100 + 7 * 86400000), true);
});

test('editing invoice details preserves historical money, missing dates and concurrent payments', () => {
  const original = { toName: 'A', total: '100.75', paid: 110.25, tip: 1.1 };
  const form = invoiceForm(original);
  assert.deepEqual(invoiceChanges(original, form), {});
  const patch = invoiceChanges(original, { ...form, toName: 'B' });
  assert.deepEqual(patch, { toName: 'B' });
  assert.equal(paymentMatches({ ...original, paid: 125 }, original, patch), false);
  assert.equal(paymentMatches({ ...original, toName: 'C' }, original, patch), false);
  assert.equal(paymentMatches({ ...original, pets: 'Milo' }, original, patch), true);
  assert.deepEqual(invoiceChanges(original, { ...form, paid: '78.65' }), { paid: 78.65 });
  for (const paid of ['99.999', '120', '', '-1', '20x']) {
    assert.throws(() => invoiceChanges(original, { ...form, paid }));
  }
});

const empty = () => Object.fromEntries(COLLECTION_KEYS.map(key => [key, []]));
const rows = (n, fields) => Array.from({ length: n }, (_, i) => ({ id: String(i), ...fields }));

test('full backup includes legacy records, nested data and more than 500 rows per collection', async () => {
  const data = {
    clients: rows(501, { name: 'Pat', pets: [{ name: 'Spot' }] }),
    invoices: rows(611, { total: '100', paid: '50', tip: '2' }),
    bookings: rows(520, { startDate: '2020-03-02' }),
    ownPets: rows(510, { name: 'Spot' }),
    reminders: rows(501, { text: 'Check in' }),
    donations: rows(503, { amount: 50 }),
    errands: rows(505, { title: 'Food' }),
  };
  data.invoices[0].createdAt = new Timestamp(1700000000, 123456000);
  const all = await readCloud(null, async key => ({
    metadata: {}, docs: data[key].map(row => ({ id: row.id, data: () => ({ ...row, id: 'stale' }) })),
  }));
  const restored = parseBackup(makeBackup(all, []));
  for (const key of COLLECTION_KEYS) assert.deepEqual(restored[key], data[key]);
  assert.deepEqual(summarizeInvoices(restored.invoices), {
    total: 61100, paid: 30550, tip: 1222, outstanding: 30550, collected: 31772, count: 611,
  });
});

test('failed, cached or pending reads cannot produce a partial backup', async () => {
  for (const metadata of [{ fromCache: true }, { hasPendingWrites: true }, null]) {
    await assert.rejects(readCloud(null, async key => {
      if (key === 'donations' && !metadata) throw new Error('offline');
      return { docs: [], metadata: key === 'donations' ? metadata : {} };
    }));
  }
});

test('invalid, incomplete, demo and duplicate files fail before restore', () => {
  const data = { ...empty(), services: [] };
  assert.throws(() => parseBackup('{'));
  for (const patch of [{ version: 3 }, { demo: true }, { bookings: undefined },
    { clients: null }, { invoices: [null] }, { errands: [['x']] }, { ownPets: [{ id: '' }] },
    { reminders: [{ text: 'x' }] }, { bookings: [{ id: 'a/b', startDate: '2025-01-01' }] },
    { donations: [{ id: '1', amount: 1 }, { id: '1', amount: 2 }] },
    { clients: [{ id: 7, name: 'Numeric id' }] },
    { services: [{ id: '1', name: 'Basic', price: 'free' }] }, { services: [{ id: '1', price: 10 }] }]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...data, ...patch })));
  }
});

test('legacy timestamps survive and current records and prices take precedence', () => {
  const data = parseBackup(JSON.stringify({ ...empty(),
    invoices: [{ id: 'a', total: 9 }, { id: 'b', total: 4, createdAt: { seconds: 100, nanoseconds: 4000 } }],
    services: [{ id: '1', name: 'Basic', price: 10 }],
  }));
  const current = { ...empty(), invoices: [{ id: 'a', total: 99 }, { id: 'other', total: 77 }] };
  const plan = planRestore(data, current, [{ id: '1', name: 'Basic', price: 10 }]);
  assert.equal(plan.skipped, 1);
  assert.deepEqual(plan.services, []);
  assert.deepEqual(plan.records, [{ key: 'invoices', id: 'b',
    fields: { total: 4, createdAt: new Timestamp(100, 4000) } }]);
});

test('transactions recheck concurrent inserts, read before writing and allow safe retries', async () => {
  const db = getFirestore(initializeApp({ projectId: 'demo-backup-test' }));
  const plan = planRestore({ ...empty(), reminders: rows(21, { text: 'old' }), services: [] }, empty(), []);
  const saved = new Map([['reminders/0', { text: 'new' }]]);
  let calls = 0;
  const transact = async (_, work) => {
    if (++calls === 2) throw new Error('interrupted');
    let writing = false;
    return work({
      get: async ref => {
        assert.equal(writing, false);
        return { ref, exists: () => saved.has(ref.path) };
      },
      set: (ref, fields) => {
        writing = true;
        assert.ok(fields.createdAt);
        assert.ok(!saved.has(ref.path));
        saved.set(ref.path, fields);
      },
    });
  };
  await assert.rejects(restoreMissing(db, plan.records, transact), /interrupted/);
  assert.equal(await restoreMissing(db, plan.records, transact), 13);
  assert.equal(await restoreMissing(db, plan.records, transact), 0);
  assert.equal(saved.size, 21);
  assert.deepEqual(saved.get('reminders/0'), { text: 'new' });
});

test('overpayments and tips do not erase another invoice balance', () => {
  assert.equal(summarizeInvoices([{ total: 40, paid: 80, tip: 100 }, { total: 50 }]).outstanding, 50);
});

test('client ranking uses IDs and legacy names without restricting all-time totals', () => {
  const invoices = rows(601, { clientId: 'a', toName: 'Other', total: 100 });
  invoices.push({ toName: '  PAT ', total: '14' }, { clientId: 'deleted', total: 90 });
  const top = topClients([{ id: 'a', name: 'Pat' }, { id: 'b', name: 'Other' }], invoices);
  assert.equal(top.length, 1);
  assert.equal(top[0].total, 60114);
  assert.equal(summarizeInvoices(invoices).total, 60204);
});

test('old and undated invoices remain selectable outside the six-month chart', () => {
  const groups = groupByMonth([{ dateSaved: '2019-03-31' }, { dateSaved: '2019-03-01T00:00:00Z' },
    { dateSaved: '2025-02-30' }, { total: 9 }]);
  assert.equal(groups.get(2019 * 12 + 2).length, 2);
  assert.equal(groups.get(-1).length, 2);
});

test('odd legacy records never block a backup, and restore them unchanged', async () => {
  const odd = {
    ...empty(),
    invoices: [{ id: 'i1', paid: '' }, { id: 'i2', total: 'bad', lineItems: 'x' }, { id: 'draft-inv-1', total: 400, paid: 200 }],
    bookings: [{ id: 'b1', startDate: '' }, { id: 'b2', daySchedule: [null, { date: '2026-12-21' }] },
      { id: 'draft-bk-1', startDate: '2026-12-18', endDate: '2026-12-21' }],
    errands: [{ id: 'e1', title: '', items: 'milk' }, { id: 'e2' }],
    clients: [{ id: 'c1', pets: 'Coco' }, { id: 'c2', name: 'Jo', pets: [null, 'Milo'] }, { id: 'draft-client-1', name: 'Mia' }],
    reminders: [{ id: 'r1' }], ownPets: [{ id: 'o1', name: '' }], donations: [{ id: 'd1', amount: '' }],
  };
  const file = makeBackup(odd, [{ id: '1', name: 'Basic Visit', price: 200 }]);
  const data = parseBackup(file);
  for (const key of COLLECTION_KEYS) assert.deepEqual(data[key], odd[key]);
  const counted = await checkDownload(new Blob([file]), null);
  assert.equal(counted.total, 14);

  const plan = planRestore(data, { ...empty(), bookings: [{ id: 'b1' }] }, []);
  assert.equal(plan.skipped, 1);
  assert.equal(plan.records.length, 13);
  assert.ok(plan.records.some(r => r.key === 'bookings' && r.id === 'draft-bk-1'));
  assert.ok(plan.records.some(r => r.key === 'invoices' && r.id === 'draft-inv-1'));
  assert.deepEqual(plan.records.find(r => r.id === 'c1').fields, { pets: 'Coco' });

  const db = getFirestore(initializeApp({ projectId: 'demo-backup-odd' }, 'odd'));
  const saved = new Map();
  const transact = async (_, work) => work({
    get: async ref => ({ ref, exists: () => saved.has(ref.path) }),
    set: (ref, fields) => saved.set(ref.path, fields),
  });
  assert.equal(await restoreMissing(db, plan.records, transact), 13);
  assert.deepEqual(saved.get('bookings/b2').daySchedule, [null, { date: '2026-12-21' }]);
  assert.equal(saved.get('invoices/i1').paid, '');
  assert.ok(saved.has('clients/draft-client-1'));
});

test('restore only adds missing services and never overwrites current prices', () => {
  const data = parseBackup(JSON.stringify({ ...empty(), services: [
    { id: '1', name: 'Basic Visit', price: 250 }, { id: '2', name: 'Play & Visit', price: 250 },
    { id: 'x9', name: 'Overnight', price: 900 },
  ] }));
  const current = [
    { id: '1', name: 'Basic Visit', price: 200, defaultSub: 'up to 2 pets' },
    { id: '2', name: 'Play & Visit', price: 250, defaultSub: 'up to 2 pets' },
    { id: '5', name: 'Bath', price: 150, defaultSub: '' },
  ];
  const plan = planRestore(data, empty(), current);
  assert.deepEqual(plan.services.map(s => s.id), ['x9']);
  assert.deepEqual(mergeServices(current, plan.services).map(s => [s.id, s.price]),
    [['1', 200], ['2', 250], ['5', 150], ['x9', 900]]);
  assert.deepEqual(mergeServices(current, []), current);
  assert.deepEqual(planRestore(data, empty(), mergeServices(current, plan.services)).services, []);
});
