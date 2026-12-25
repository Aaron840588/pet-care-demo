import test from 'node:test';
import assert from 'node:assert/strict';
import { glanceWeek } from './glance.js';
import { makeDay } from './scheduleLogic.js';

const today = '2026-12-18';
const clients = [
  { id: 'a', name: 'Ana', area: 'Maple Hill', pets: [{ name: 'Mochi' }, { name: 'Tofu' }] },
  { id: 'b', name: 'Ben', address: 'Purok 2, Lakeview', pets: ['Rex'] },
];
const bookings = [
  { id: 'x', clientId: 'a', status: 'active', startDate: '2026-12-17', endDate: '2026-12-21', service: 'Basic Visit|200' },
  { id: 'y', clientId: 'b', status: 'tentative', startDate: today, endDate: '2026-12-20',
    daySchedule: [makeDay(today, 'Twice-a-day Visit|350'), makeDay('2026-12-20', 'Basic Visit|200')] },
  { id: 'z', clientId: 'b', status: 'cancelled', startDate: today, endDate: today, service: 'Basic Visit|200' },
];

test('counts bookings, pets and areas per day and for the week', () => {
  const { days, totals } = glanceWeek(bookings, clients, today);
  assert.equal(days.length, 7);
  assert.deepEqual(totals, { bookings: 2, pets: 3, areas: 2 });
  const first = days[0];
  assert.equal(first.isToday, true);
  assert.equal(first.bookings, 2);
  assert.equal(first.pets, 3);
  assert.equal(first.visits, 3);
  assert.equal(first.tentative, 1);
  assert.deepEqual(first.areas.map(a => a.area).sort(), ['Lakeview', 'Maple Hill']);
});

test('multi-day position follows calendar range or the explicit day schedule', () => {
  const { days } = glanceWeek(bookings, clients, today);
  const ana = d => days[d].areas.flatMap(a => a.rows).find(r => r.name === 'Ana');
  assert.deepEqual([ana(0).day, ana(0).of], [2, 5]);
  assert.deepEqual([ana(3).day, ana(3).of], [5, 5]);
  assert.equal(ana(4), undefined);
  const ben = days[2].areas.flatMap(a => a.rows).find(r => r.name === 'Ben');
  assert.deepEqual([ben.day, ben.of], [2, 2]);
  assert.equal(days[1].areas.flatMap(a => a.rows).some(r => r.name === 'Ben'), false);
});

test('missing client still shows the booking under No area', () => {
  const { days } = glanceWeek([{ id: 'q', clientName: 'Walk-in', status: 'active', startDate: today, service: 'Basic Visit|200' }], [], today);
  assert.equal(days[0].areas[0].area, 'No area');
  assert.equal(days[0].areas[0].rows[0].name, 'Walk-in');
  assert.equal(days[0].pets, 0);
});

test('same client twice on one day counts pets once; No area is not an area', () => {
  const extra = { id: 'w', clientId: 'a', status: 'tentative', startDate: today, service: 'Basic Visit|200' };
  const lost = { id: 'v', clientName: 'Walk-in', status: 'active', startDate: today, service: 'Basic Visit|200' };
  const { days, totals } = glanceWeek([bookings[0], extra, lost], clients, today);
  assert.equal(days[0].pets, 2);
  assert.equal(days[0].bookings, 3);
  assert.equal(totals.areas, 1);
});

test('long stays past 120 days keep their day number', () => {
  const long = { id: 'l', clientId: 'a', status: 'active', startDate: '2026-06-01', endDate: '2027-01-30', service: 'Basic Visit|200' };
  const row = glanceWeek([long], clients, today).days[0].areas[0].rows[0];
  assert.equal(row.day, 201);
  assert.equal(row.of, 244);
});
