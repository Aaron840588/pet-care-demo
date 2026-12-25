import { bookingForDisplay, calendarDate } from './dates.js';
import { monthlySchedule } from './monthlySchedule.js';
import { dailyVisits } from './visitProgress.js';
import { workload } from './workload.js';
import { repeatPlan } from './visitPlanning.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { agenda, areaOf, clientIndex, matchesClient, possibleDuplicate, reviewItems, visitBounds } from './dailyReview.js';
import { profileOf, profilePatch } from './clientNotes.js';
import { summarizeInvoices, topClients } from './earnings.js';
import { makeBackup, parseBackup, COLLECTION_KEYS } from './backup.js';

const today = '2026-12-18';
const a = { id: 'a', name: 'Mia', address: 'Road, East', contact: '0917 000 0000',
  pets: ['Ginger', { name: 'Milo', medications: [{ name: 'Sample' }] }], keyStatus: 'received' };
const b = { ...a, id: 'b', name: ' Mia ', area: 'West' };
const booking = { id: 's', clientId: 'a', status: 'pending', date: today, total: '100' };

test('upcoming uses the next real visit and separates old, cancelled and undated records', () => {
  const gap = { ...booking, id: 'gap', daySchedule: [{ date: '2026-12-22' }, { date: '2026-12-01' }] };
  const rows = [1,2,3,4].map(i => ({ ...booking, date: '2026-12-' + i }));
  const q = agenda([...rows, gap, booking, { ...booking, status: 'cancelled' },
    { ...booking, status: 'tentative' }, { ...booking, date: 'bad' }], today);
  // A booking whose next visit is today is in progress, not upcoming.
  assert.deepEqual(q.upcoming.map(x => x.next), ['2026-12-22']);
  assert.equal(q.overdue.length, 4);
  assert.equal(q.tentative.length, 1);
  assert.equal(q.undated.length, 1);
  assert.equal(visitBounds({ startDate: '2026-12-16', endDate: '2026-12-21' }, today).next, today);
  assert.equal(gap.next, undefined);
});

test('upcoming is date-based: future active bookings count, in-progress pending ones do not', () => {
  const jo = { id: 'jo', status: 'active', clientId: 'a', startDate: '2026-12-20', endDate: '2026-12-27',
    daySchedule: ['20','21','22','23','24','26','27'].map(d => ({ date: '2026-12-' + d })) };
  const ana = { id: 'ana', status: 'pending', startDate: '2026-12-30', endDate: '2027-01-02' };
  const mia = { id: 'mia', status: 'active', startDate: '2026-12-18', endDate: '2026-12-21' };
  const done = { id: 'done', status: 'done', date: '2026-12-28' };
  const leo = { id: 'leo', status: 'tentative', date: '2026-12-24' };
  const legacy = { id: 'old', status: 'pending', date: '2026-12-29' };
  const onDec18 = agenda([jo, ana, mia, done, leo, legacy], today);
  assert.deepEqual(onDec18.upcoming.map(x => x.id), ['jo', 'old', 'ana']);
  assert.deepEqual(onDec18.tentative.map(x => x.id), ['leo']);
  const onDec31 = agenda([jo, ana, mia, done, leo, legacy], '2026-12-31');
  assert.deepEqual(onDec31.upcoming.map(x => x.id), []);
  assert.deepEqual(onDec31.overdue.map(x => x.id).sort(), ['jo', 'leo', 'mia', 'old']);
  // Jo visits today (Dec 24): in progress, not upcoming. On the skipped Dec 25
  // there is no visit today, so the next real visit (Dec 26) is listed.
  assert.deepEqual(agenda([jo], '2026-12-24').upcoming, []);
  assert.deepEqual(agenda([jo], '2026-12-25').upcoming.map(x => x.next), ['2026-12-26']);
});

test('numeric booking strings remain separate from collected payments, tips and balances', () => {
  const rows = [booking, { ...booking, total: '200', status: 'done' },
    { ...booking, status: 'tentative' }, { ...booking, status: 'canceled' }];
  const [card] = clientIndex([a], rows, [{ clientId:'a', total:'500', paid:'100', tip:20 }], today);
  assert.equal(card.total, 300);
  assert.equal(card.balance.collected, 120);
  assert.equal(card.balance.outstanding, 400);
  assert.equal(card.history.length, 1);
  assert.equal(card.upcoming.length, 2);
});

test('shared names never duplicate older income and all invoices remain in backup and earnings', () => {
  const invoices = Array.from({ length: 705 }, (_, i) => ({ id: 'i'+i, toName: 'MIA', total: '100', paid: '20' }));
  invoices[1].clientId = 'a';
  assert.deepEqual(topClients([a,b], invoices).map(row => row.count), [1]);
  assert.equal(topClients([a], invoices)[0].count, 705);
  const records = Object.fromEntries(COLLECTION_KEYS.map(k => [k, []]));
  const copy = parseBackup(makeBackup({ ...records, invoices, clients:[a,b], bookings:[booking] }, []));
  assert.equal(summarizeInvoices(copy.invoices).collected, 14100);
  assert.deepEqual(copy.invoices, invoices);
  assert.deepEqual(copy.clients, [a,b]);
});

test('client lookup handles legacy pets, phone formats and area labels', () => {
  const [card] = clientIndex([a], [], [], today);
  for (const query of ['ginger','MILO','east','0917000','Mia']) assert.ok(matchesClient(card, query));
  assert.equal(possibleDuplicate([a], { contact:'+63 917 000 0000' }), a);
  assert.equal(possibleDuplicate([a], a, 'a'), undefined);
  assert.equal(areaOf(a), 'East');
  assert.equal(areaOf(b), 'West');
});

test('resuming edits writes only touched fields and rejects concurrent or deleted profiles', () => {
  const original = profileOf(a);
  const edited = { ...original, area:'Uptown' };
  assert.deepEqual(profilePatch(original, edited, { ...a, keyStatus:'returned', pets:[] }), { area:'Uptown' });
  assert.throws(() => profilePatch(original, edited, { ...a, area:'South' }), /changed/);
  assert.throws(() => profilePatch(original, edited, undefined), /unavailable/);
});

test('wrap up excludes linked invoices and keeps keys for continuing visits', () => {
  const rows = [booking, { ...booking, id:'next', date:'2026-12-20' }, { ...booking, id:'old', status:'cancelled' }];
  const result = reviewItems(rows, [], [a,b], today);
  assert.deepEqual(result.needsInvoice, [booking]);
  assert.deepEqual(result.keys, [b]);
  assert.equal(result.tomorrow, '2026-12-19');
  assert.equal(reviewItems(rows, [{bookingId:'s'}], [a,b], today).needsInvoice.length, 0);
});

test('legacy dates agree across Today, monthly list, repeat and availability without rewriting originals', () => {
  const original = { ...booking, date:'2026-2-3', service:'Basic Visit|200',
    daySchedule: [{date:'2026-2-3'}, {date:'2026-2-5'}] };
  const row = bookingForDisplay(original);
  const date = '2026-02-03';
  assert.equal(dailyVisits([row], [a], date).length, 1);
  assert.equal(monthlySchedule([row], [a], 2026, 1)[0].lines[0].range, '3, 5');
  assert.equal(workload([row], [date], date).get(date).confirmed, 1);
  assert.deepEqual(repeatPlan(row, date).map(d => d.date), [date, '2026-02-05']);
  assert.equal(original.daySchedule[0].date, '2026-2-3');
  assert.equal(original.date, '2026-2-3');
  assert.equal(bookingForDisplay(row), row);
  assert.equal(calendarDate('2026-2-29'), '');
  assert.equal(calendarDate('2028-2-29'), '2028-02-29');
});

test('legacy booking value falls back to finalTotal but preserves explicit zero', () => {
  const cards = clientIndex([a], [{ ...booking, total:undefined, finalTotal:'220' },
    { ...booking, total:0, finalTotal:500 }], [], today);
  assert.equal(cards[0].total, 220);
  assert.equal(cards[0].balance.collected, 0);
});

test('clients with pets saved as one string or with empty entries stay searchable', async () => {
  const { clientPets } = await import('./dailyReview.js');
  assert.deepEqual(clientPets({ pets: 'Coco' }), ['Coco']);
  assert.deepEqual(clientPets({ pets: [null, 'Milo', { name: 'Luna' }] }), ['Milo', { name: 'Luna' }]);
  assert.deepEqual(clientPets({}), []);
  const cards = clientIndex([{ id: 'x', name: 'Leo', pets: 'Coco' }, { id: 'y', name: 'Jo', pets: [null, { name: 'Salt' }] }],
    [{ id: 'b', clientId: 'x', status: 'active', startDate: '2026-12-24', endDate: '2026-12-24', total: 250 }], [], '2026-12-21');
  assert.ok(matchesClient(cards[0], 'coco'));
  assert.ok(matchesClient(cards[1], 'salt'));
  assert.equal(cards[0].total, 250);
});
