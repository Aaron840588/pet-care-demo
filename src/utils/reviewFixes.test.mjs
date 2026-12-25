import test from 'node:test';
import assert from 'node:assert/strict';
import { otherNumber, parseReply } from './messengerForm.js';
import { buildVisitScheduleFromRange, datesFit, resizeStay } from './scheduleLogic.js';
import { fitExtraPets, petsAbove } from './calculations.js';
import { coveredText, invoiceLines } from './invoiceLogic.js';
import { reportToOpen } from './reportQueue.js';

const services = [
  { id: '1', name: 'Basic Visit', price: 200, defaultSub: 'up to 2 pets' },
  { id: '2', name: 'Play & Visit', price: 250, defaultSub: 'up to 2 pets' },
  { id: '3', name: 'Twice-a-day Visit', price: 350, defaultSub: 'up to 2 pets' },
];
const asked = text => parseReply('Name: Test\nDates: Jan 7 2027\nService: ' + text, { today: '2026-12-24', clients: [], services });

test('a service with another number of visits is asked, not guessed', () => {
  for (const text of ['Basic Visit (2 visits)', 'Basic Visit x2', 'Basic Visit 2 visits', 'Basic Visit, dalawang beses', 'Basic Visit two visits', 'Basic Visit 3 times a day', 'Twice-a-day Visit 1 visit']) {
    const reply = asked(text);
    assert.equal(reply.service, '', text);
    assert.ok(reply.checks.some(check => check.startsWith('Service not matched')), text);
  }
  for (const [text, key] of [['Basic Visit', 'Basic Visit|200'], ['Basic Visit - 1 visit', 'Basic Visit|200'], ['Basic Visit 2 pets', 'Basic Visit|200'], ['Basic Visit ₱200', 'Basic Visit|200'],
    ['Basic Visit for 2 cats', 'Basic Visit|200'], ['Twice-a-day Visit (2 visits)', 'Twice-a-day Visit|350'], ['Twice-a-day Visit', 'Twice-a-day Visit|350']]) assert.equal(asked(text).service, key, text);
});

test('the same name with another number is not the same person', () => {
  assert.equal(otherNumber({ contact: '0917 000 0001' }, '0918-000-0002'), true);
  assert.equal(otherNumber({ contact: '+63 917 000 0001' }, '09170000001'), false);
  assert.equal(otherNumber({ contact: '' }, '09170000001'), false);
  assert.equal(otherNumber({ contact: '0917 000 0001' }, ''), false);
  assert.equal(otherNumber({ contact: 'FB messenger', phone: '09180000002' }, '09170000001'), true);
});

test('a stay made too long never loses a day in the middle without saying so', () => {
  const key = 'Basic Visit|200';
  const days = buildVisitScheduleFromRange('2027-01-02', '2027-04-30', [], key);
  const longer = resizeStay(days, {}, '2026-12-31', '2027-04-30', key).days;
  assert.equal(longer.length, 120);
  assert.equal(datesFit(longer, '2026-12-31', '2027-04-30'), false);
  assert.equal(longer[0].date, '2027-01-01');
  assert.equal(longer[1].date, '2027-01-02');
  const fits = resizeStay(days, {}, '2027-01-01', '2027-04-30', key).days;
  assert.equal(datesFit(fits, '2027-01-01', '2027-04-30'), true);
  const both = resizeStay(days, {}, '2026-12-31', '2027-05-02', key).days;
  assert.equal(datesFit(both, '2026-12-31', '2027-05-02'), false);
});

test('extra pets: the price tells two services with one name apart', () => {
  const two = [...services, { id: '9', name: 'Basic Visit', price: 300, defaultSub: 'up to 3 pets' }];
  assert.equal(petsAbove('Basic Visit|300', 3, two), 0);
  assert.equal(petsAbove('Basic Visit|200', 3, two), 1);
  assert.equal(petsAbove('Basic Visit|180', 3, two), 0); // neither: nothing is suggested
  assert.equal(petsAbove('Play & Visit|230', 3, two), 1); // an older price of the only one
  assert.equal(petsAbove('Gone|100', 3, two), 1);
});

test('extra pets they added with the button follow the service, never upwards', () => {
  const day = (date, service, extraPets) => ({ date, service, extraPets });
  const big = [...services, { id: '9', name: 'Big', price: 300, defaultSub: 'up to 3 pets' }];
  let fit = fitExtraPets([day('a', 'Big|300', 1), day('b', 'Basic Visit|200', 1)], [], 3, big);
  assert.deepEqual([fit.days.map(d => d.extraPets), fit.again], [[0, 1], false]);
  fit = fitExtraPets([day('a', 'Big|300', 2), day('b', 'Big|300', 1)], ['a'], 3, big); // they typed the 2
  assert.deepEqual([fit.days.map(d => d.extraPets), fit.again], [[2, 0], false]);
  fit = fitExtraPets([day('a', 'Basic Visit|200', 0), day('b', 'Basic Visit|200', 1)], [], 3, big);
  assert.deepEqual([fit.days.map(d => d.extraPets), fit.again], [[0, 0], true]);
});

test('the invoice says how many pets the service covers', () => {
  const more = [...services, { id: '9', name: 'Big', price: 300, defaultSub: 'up to 3 pets' }, { id: '8', name: 'Basic Visit', price: 300, defaultSub: 'up to 3 pets' }];
  const booking = service => ({ startDate: '2027-01-07', endDate: '2027-01-07', total: 300, daySchedule: [{ date: '2027-01-07', service }] });
  assert.equal(invoiceLines(booking('Big|300'), more)[0].subtitle, '(up to 3 pets)');
  assert.equal(invoiceLines(booking('Basic Visit|300'), more)[0].subtitle, '(up to 3 pets)');
  assert.equal(invoiceLines(booking('Basic Visit|200'), more)[0].subtitle, '(up to 2 pets)');
  assert.equal(coveredText('Basic Visit', 180, more), '');
  assert.equal(coveredText('Gone', 100, more), '(up to 2 pets)');
  assert.equal(invoiceLines(booking('Big|300'))[0].subtitle, '(up to 2 pets)');
});

test('Report opens the visit just ticked, also when visit 2 was ticked first', () => {
  const slots = [1, 2].map(index => ({ index, done: true }));
  assert.equal(reportToOpen(slots, () => 'unchecked', undefined, 1).index, 1);
  assert.equal(reportToOpen(slots, () => 'unchecked', undefined).index, 2);
  assert.equal(reportToOpen(slots, slot => (slot.index === 1 ? 'sent' : 'unchecked'), undefined, 1).index, 2);
});
