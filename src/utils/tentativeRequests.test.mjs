import test from 'node:test';
import assert from 'node:assert/strict';
import { requestBooking, requestContact, sameName } from './tentativeRequests.js';
import { makeDay } from './scheduleLogic.js';
import { agenda } from './dailyReview.js';
import { workload } from './workload.js';
import { dailyVisits } from './visitProgress.js';

const days = ['2026-12-20', '2026-12-21'].map(date => {
  const day = makeDay(date, 'Basic Visit|200');
  delete day.time;
  return day;
});
const base = { days, requestId: 'r1', startDate: '2026-12-20', endDate: '2026-12-21', total: 400,
  discount: { mode: 'none', value: 0, label: '', appliesTo: 'service' } };

test('a request from someone new is a date-only tentative booking with no time fields', () => {
  const b = requestBooking({ ...base, name: '  Liza Cruz ', contact: ' 0917 555 0101 ', note: 'Asked on Messenger' });
  assert.equal(b.status, 'tentative');
  assert.equal(b.clientId, '');
  assert.equal(b.clientName, 'Liza Cruz');
  assert.equal(b.dateOnly, true);
  assert.equal(b.sourceDraftId, 'r1');
  assert.equal(b.days, 2);
  assert.equal(b.service, 'Basic Visit|200');
  assert.equal(b.notes, 'Contact: 0917 555 0101\nAsked on Messenger');
  assert.equal(requestContact(b.notes), '0917 555 0101');
  assert.ok(!('timeText' in b));
  assert.ok(b.daySchedule.every(day => !('time' in day)));
});

test('a request for an existing client links the client and keeps notes clean', () => {
  const b = requestBooking({ ...base, client: { id: 'c1', name: 'Ate Maria' }, name: 'ignored', contact: '0917', note: '' });
  assert.equal(b.clientId, 'c1');
  assert.equal(b.clientName, 'Ate Maria');
  assert.equal(b.notes, '');
  assert.equal(requestContact(b.notes), '');
});

test('held dates reserve capacity, stay out of today\'s visits and drop out once declined', () => {
  const held = { id: 'h', ...requestBooking({ ...base, name: 'Liza' }) };
  const load = workload([held], ['2026-12-20'], '2026-12-18').get('2026-12-20');
  assert.equal(load.tentative, 1);
  assert.equal(load.confirmed, 0);
  assert.equal(agenda([held], '2026-12-18').tentative.length, 1);
  assert.equal(dailyVisits([held], [], '2026-12-20').length, 0);
  const declined = { ...held, status: 'cancelled' };
  assert.equal(workload([declined], ['2026-12-20'], '2026-12-18').get('2026-12-20').tentative, 0);
  assert.equal(agenda([declined], '2026-12-18').tentative.length, 0);
  const confirmed = { ...held, status: 'pending', clientId: 'c9' };
  assert.equal(workload([confirmed], ['2026-12-20'], '2026-12-18').get('2026-12-20').confirmed, 1);
});

test('names match ignoring case and spacing, never on blanks', () => {
  assert.ok(sameName(' ate  Maria', 'Ate Maria'));
  assert.ok(!sameName('', ''));
  assert.ok(!sameName('Maria', 'Mariah'));
});
