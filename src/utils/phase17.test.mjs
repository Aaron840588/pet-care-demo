import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstVisitDate, shownStatus, withClientName } from './bookingStatus.js';
import { protectStorage, storageProtected } from './persistStorage.js';
import { copyTimes } from './visitTimes.js';
import { missedVisits } from './missedVisits.js';
import { billingChoices } from './billingLookup.js';
import { prepRevision } from './planner.js';
import { visitMessageCurrent } from './assistant.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const today = '2026-12-23';
const day = (date, service = 'Basic Visit|200', extra = {}) => ({ date, service, ...extra });

test('Upcoming reads as Active from the first visit date, not before', () => {
  const booking = { id: 'b', status: 'pending', startDate: today, endDate: '2026-12-26' };
  assert.equal(shownStatus(booking, '2026-12-22'), 'pending');
  assert.equal(shownStatus(booking, today), 'active');
  assert.equal(shownStatus(booking, '2026-12-25'), 'active');
  // Ended but never marked done: Active, so it stays visible until the sitter closes it.
  assert.equal(shownStatus(booking, '2027-01-02'), 'active');
});

test('Selected dates with gaps use the earliest real visit', () => {
  const booking = { status: 'pending', startDate: '2026-12-20', daySchedule: [day('2026-12-25'), null, day('2026-12-24')] };
  assert.equal(firstVisitDate(booking), '2026-12-24');
  assert.equal(shownStatus(booking, today), 'pending');
  assert.equal(shownStatus(booking, '2026-12-24'), 'active');
});

test('Only confirmed Upcoming bookings change by date', () => {
  for (const status of ['tentative', 'done', 'cancelled', 'canceled', 'active']) {
    assert.equal(shownStatus({ status, startDate: today }, today), status);
  }
  assert.equal(shownStatus({ status: 'active', startDate: '2027-01-01' }, today), 'active');
  assert.equal(shownStatus({ startDate: today }, today), 'active');
  assert.equal(shownStatus({ startDate: 'TBD' }, today), 'pending');
  assert.equal(shownStatus({ status: 'pending', startDate: today }), 'pending');
  assert.equal(shownStatus(undefined, today), 'pending');
});

test('The date change never touches the saved booking, open drafts or preparation checks', () => {
  const booking = Object.freeze({ id: 'b', clientId: 'c', status: 'pending', startDate: today, endDate: today });
  shownStatus(booking, today);
  assert.equal(booking.status, 'pending');
  const row = { booking, client: { name: 'Ann' }, visits: 1, times: [] };
  assert.match(prepRevision(row, today), /"pending"/);
  // The draft comparison and the shared data keep the saved status.
  const schedule = read('../views/ScheduleView.jsx');
  assert.match(schedule, /row\.endDate, row\.status, row\.notes/);
  assert.match(schedule, /status: {4}booking\.status {4}\|\| 'pending'/);
  assert.doesNotMatch(read('../store/DataContext.jsx'), /shownStatus/);
});

test('A renamed client shows the current name and keeps the old one searchable', () => {
  const names = new Map([['c', 'Johnny Reyes']]);
  const old = Object.freeze({ id: 'b', clientId: 'c', clientName: 'John Doe', status: 'pending' });
  assert.deepEqual(withClientName(old, names), { ...old, clientName: 'Johnny Reyes', savedClientName: 'John Doe' });
  assert.equal(old.clientName, 'John Doe');
  const same = { clientId: 'c', clientName: 'Johnny Reyes' };
  assert.equal(withClientName(same, names), same);
  const removed = { clientId: 'gone', clientName: 'Mia' };
  assert.equal(withClientName(removed, names), removed);
  // Unlinked requests compare every field before confirming, so leave them exact.
  const request = { clientId: '', clientName: 'John Doe' };
  assert.equal(withClientName(request, names), request);
});

test('Current names and dates are display only: writes and backups use the saved rows', () => {
  const context = read('../store/DataContext.jsx');
  assert.match(context, /const original = bookings\.find\(b => b\.id === id\)/);
  assert.match(context, /bookings\.map\(row => withClientName\(bookingForDisplay\(row\), names\)\)/);
  assert.match(context, /await readCloud\(db\)/);
  for (const file of ['../views/ScheduleView.jsx', '../features/schedule/QuickRequest.jsx']) {
    assert.doesNotMatch(read(file), /savedClientName:/);
  }
});

test('One time can be copied to all days without adding visits', () => {
  const days = [
    day('2026-12-23', 'Twice-a-day Visit|450', { visitTimes: ['08:00', '18:00'], visitEnds: ['09:00'] }),
    day('2026-12-24', 'Twice-a-day Visit|450'),
    day('2026-12-25', 'Basic Visit|200'),
    day('2026-12-26', 'Twice-a-day Visit|450', { visitTimes: ['10:00', '18:00'], visitEnds: ['', '19:00'] }),
  ];
  const result = copyTimes(days, '2026-12-23');
  assert.deepEqual([result.changed, result.replaced], [3, 1]);
  assert.equal(result.days[0], days[0]);
  assert.deepEqual(result.days[1].visitTimes, ['08:00', '18:00']);
  assert.deepEqual(result.days[1].visitEnds, ['09:00']);
  assert.deepEqual(result.days[2].visitTimes, ['08:00']);
  assert.deepEqual(result.days[3].visitTimes, ['08:00', '18:00']);
  assert.deepEqual(result.days[3].visitEnds, ['09:00']);
  for (let i = 0; i < days.length; i++) {
    assert.equal(result.days[i].service, days[i].service);
    assert.equal(result.days[i].date, days[i].date);
  }
  assert.equal(days[1].visitTimes, undefined);
});

test('Copying one visit time keeps the other visit and does nothing when empty or equal', () => {
  const twice = 'Twice-a-day Visit|450';
  const days = [day('2026-12-23', twice, { visitTimes: ['08:00'] }), day('2026-12-24', twice, { visitTimes: ['', '17:00'] })];
  const result = copyTimes(days, '2026-12-23');
  assert.deepEqual(result.days[1].visitTimes, ['08:00', '17:00']);
  assert.equal(result.replaced, 0);
  assert.equal(copyTimes(result.days, '2026-12-23').changed, 0);
  assert.equal(copyTimes([day('2026-12-23'), day('2026-12-24')], '2026-12-23').changed, 0);
  assert.equal(copyTimes(days, '2030-01-01').changed, 0);
  // A hidden second time on a once-a-day date is not copied out.
  const hidden = [day('2026-12-23', undefined, { visitTimes: ['08:00', '20:00'] }), day('2026-12-24', twice)];
  assert.deepEqual(copyTimes(hidden, '2026-12-23').days[1].visitTimes, ['08:00']);
});

test('Yesterday lists only confirmed visits that were not ticked', () => {
  const clients = [{ id: 'c', name: 'Ann' }];
  const base = { clientId: 'c', startDate: '2026-12-22', endDate: '2026-12-22', service: 'Twice-a-day Visit|450' };
  const rows = [
    { ...base, id: 'none', status: 'active' },
    { ...base, id: 'half', status: 'pending', visitChecks: { d20261222_v1: true } },
    { ...base, id: 'full', status: 'active', visitChecks: { d20261222_v1: true, d20261222_v2: true } },
    { ...base, id: 'closed', status: 'done' },
    { ...base, id: 'held', status: 'tentative' },
    { ...base, id: 'off', status: 'cancelled' },
    { ...base, id: 'later', status: 'active', startDate: today, endDate: today },
    { ...base, id: 'custom', status: 'active', service: 'Overnight|900' },
  ];
  const ids = keep => missedVisits(rows, clients, '2026-12-22', keep).map(row => row.booking.id).sort();
  assert.deepEqual(ids(), ['custom', 'half', 'none']);
  // Ticked in this view: still shown so it can be undone.
  assert.deepEqual(ids(new Set(['full'])), ['custom', 'full', 'half', 'none']);
  assert.deepEqual(missedVisits(rows, clients, ''), []);
});

test('Storage protection asks once and never throws', async () => {
  let asked = 0;
  const storage = held => ({ persisted: async () => held, persist: async () => { asked++; return true; } });
  assert.equal(await protectStorage(storage(true)), true);
  assert.equal(asked, 0);
  assert.equal(await protectStorage(storage(false)), true);
  assert.equal(asked, 1);
  assert.equal(await protectStorage({ persist: async () => false }), false);
  assert.equal(await protectStorage({ persist: async () => { throw new Error('blocked'); } }), null);
  assert.equal(await protectStorage(null), null);
  assert.equal(await protectStorage({}), null);
  assert.equal(await storageProtected(storage(false)), false);
  assert.equal(await storageProtected(null), null);
});

test('Billing list labels a started booking Active and keeps older calls working', () => {
  const bookings = [{ id: 'b', clientId: 'c', clientName: 'Ann', status: 'pending', startDate: today, total: 200 }];
  const detail = when => billingChoices([{ id: 'c', name: 'Ann' }], bookings, [], when).bookings[0].detail;
  assert.match(detail(today), /Active/);
  assert.match(detail('2026-12-22'), /Upcoming/);
  assert.match(detail(), /Upcoming/);
});

test('A message draft from before the update still copies for a client renamed earlier', () => {
  const client = { id: 'c', name: 'Johnny Reyes', pets: [] };
  const saved = { id: 'b', clientId: 'c', clientName: 'John Doe', status: 'active', daySchedule: [day(today)] };
  const draft = { booking: saved, client, date: today, index: 1 };
  const shown = withClientName(saved, new Map([['c', client.name]]));
  assert.equal(visitMessageCurrent(draft, today, shown, client), true);
  assert.equal(visitMessageCurrent(draft, today, { ...shown, clientId: 'x' }, client), false);
  assert.equal(visitMessageCurrent(draft, today, shown, { ...client, name: 'Someone' }), false);
  // Without a linked client the name is the only identity, so it must match.
  const loose = { ...draft, client: undefined, booking: { ...saved, clientId: '' } };
  assert.equal(visitMessageCurrent(loose, today, { ...loose.booking, clientName: 'Mia' }, undefined), false);
});

test('Small text stays readable and controls share the app font', () => {
  const css = read('../index.css');
  assert.match(css, /button, input, select, textarea \{ font-family: inherit; \}/);
  const channel = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const light = hex => [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16)))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  // Text shade on white and on the tinted badge it is used with.
  for (const [name, tint] of [['red', '#fff0f0'], ['green', '#e6f7ed'], ['orange', '#fff4e0']]) {
    const shade = css.match(new RegExp('--' + name + '-text:\\s*(#[0-9a-f]{6})'))[1];
    assert.ok(contrast(shade, '#ffffff') >= 4.5, name);
    assert.ok(contrast(shade, tint) >= 4.5, name + ' badge');
  }
});

test('Money uses the peso sign on every screen', () => {
  for (const view of ['InvoiceRecordsView', 'OwnPetsView', 'EarningsView', 'ErrandsView']) {
    assert.doesNotMatch(read('../views/' + view + '.jsx'), /PHP \{|PHP \$\{|\(PHP\)/);
  }
});
