import assert from 'node:assert/strict';
import { test } from 'node:test';

import { generateICS } from './icsExport.js';

test('generateICS exports selected non-consecutive visit dates as separate events', () => {
  const ics = generateICS({
    id: 'booking-1',
    clientName: 'Ate Rosa',
    service: 'Basic Visit|200',
    startDate: '2026-05-28',
    endDate: '2026-05-31',
    daySchedule: [
      { date: '2026-05-28', service: 'Basic Visit|200' },
      { date: '2026-05-31', service: 'Basic Visit|200' },
    ],
  });

  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20260528/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260531/);
  assert.doesNotMatch(ics, /DTSTART;VALUE=DATE:20260529/);
  assert.doesNotMatch(ics, /DTSTART;VALUE=DATE:20260530/);
});

const events = (ics) => ics.split('BEGIN:VEVENT').slice(1).map(block => ({
  uid: /UID:([^\r]+)/.exec(block)?.[1],
  start: /DTSTART;VALUE=DATE:(\d{8})\r/.exec(block)?.[1],
  end: /DTEND;VALUE=DATE:(\d{8})\r/.exec(block)?.[1],
}));

test('multi-day booking with a skipped day exports one all-day event per visit with exclusive DTEND', () => {
  const days = ['20', '21', '22', '23', '24', '26', '27'].map(d => ({ date: '2026-12-' + d, service: 'Twice-a-day|350' }));
  const ics = generateICS({ id: 'jo', clientName: 'Jo', startDate: '2026-12-20', endDate: '2026-12-27', daySchedule: days });
  const rows = events(ics);
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.map(r => [r.start, r.end]), [
    ['20261220', '20261221'], ['20261221', '20261222'], ['20261222', '20261223'],
    ['20261223', '20261224'], ['20261224', '20261225'], ['20261226', '20261227'], ['20261227', '20261228'],
  ]);
  assert.doesNotMatch(ics, /NaN|00010101|DT(START|END)[^\r]*T\d/);
  // UIDs follow the date, so removing a day keeps the others stable.
  assert.equal(rows[5].uid, 'jo-20261226@pet-care-demo');
  const fewer = events(generateICS({ id: 'jo', clientName: 'Jo', daySchedule: days.filter(d => d.date !== '2026-12-21') }));
  assert.equal(fewer.find(r => r.start === '20261226').uid, 'jo-20261226@pet-care-demo');
  assert.equal(new Set(rows.map(r => r.uid)).size, 7);
});

test('legacy bookings with only date, or start without end, export valid all-day dates', () => {
  assert.deepEqual(events(generateICS({ id: 'leo', clientName: 'Leo', date: '2026-12-24', service: 'Play & Visit|250' })),
    [{ uid: 'leo@pet-care-demo', start: '20261224', end: '20261225' }]);
  assert.deepEqual(events(generateICS({ id: 'x', startDate: '2026-12-9' })).map(r => [r.start, r.end]), [['20261209', '20261210']]);
  assert.deepEqual(events(generateICS({ id: 'y', startDate: '2026-12-30', endDate: '2027-01-01' })).map(r => [r.start, r.end]), [['20261230', '20270102']]);
  assert.equal(events(generateICS({ id: 'z', date: 'bad' })).length, 0);
});

test('year crossing Dec 31 → Jan 1 and legacy string pets', () => {
  const ics = generateICS({ id: 'ana', clientName: 'Ana', daySchedule: [{ date: '2026-12-31' }, { date: '2027-01-01' }] },
    { pets: ['Coco', { name: 'Milo' }] });
  assert.deepEqual(events(ics).map(r => [r.start, r.end]), [['20261231', '20270101'], ['20270101', '20270102']]);
  assert.match(ics, /Pets: Coco\\, Milo/);
});
