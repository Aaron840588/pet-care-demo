import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUS_TEXT } from './bookingStatus.js';
import { billingWarning } from './billingLookup.js';
import { prepRevision } from './planner.js';
import { reportProgress } from './phase16.js';
import { reportSlots } from './reportQueue.js';

test('an unconfirmed booking has one name everywhere', () => {
  assert.equal(STATUS_TEXT.tentative, 'To confirm');
  assert.match(billingWarning({ status: 'tentative' }, false), /To confirm/);
});

test('Tomorrow ticks saved by the Phase 18 app still match', () => {
  const client = { id: 'c', name: 'Mina', contact: '0917 000 0001', keyStatus: 'received',
    pets: [{ name: 'Mochi', medications: [{ name: 'Drops', dose: '1' }] }] };
  const booking = { id: 'b', clientId: 'c', status: 'active', startDate: '2026-12-24', endDate: '2026-12-24',
    service: 'Basic Visit|200', notes: 'Blue gate' };
  const row = { booking, client, visits: 1, times: [], pets: ['Mochi'], day: 1, of: 1 };
  // Changing this value asks the sitter to check every prepared client again.
  assert.equal(JSON.stringify(prepRevision(row, '2026-12-24')), '"[\\"2026-12-24\\",\\"b\\",\\"c\\",\\"active\\",1,[],\\"Blue gate\\",null,\\"Basic Visit|200\\",null,null,\\"Blue gate\\",\\"Mina\\",\\"0917 000 0001\\",null,null,\\"received\\",null,null,null,[{\\"name\\":\\"Mochi\\",\\"medications\\":[{\\"name\\":\\"Drops\\",\\"dose\\":\\"1\\"}]}]]"');
});

test('a report that was only made is never called sent', () => {
  const booking = { id: 'b', clientId: 'c', status: 'active', startDate: '2026-12-24', service: 'Basic Visit|200' };
  const [slot] = reportSlots('owner', booking, '2026-12-24');
  const empty = { getItem: () => null };
  assert.deepEqual(reportProgress(slot, new Set(), empty), { draftId: undefined, label: 'Not ticked' });
  const made = { getItem: key => key === slot.key ? null : JSON.stringify({ id: 'x', stage: 'exported' }) };
  const { label, sent } = reportProgress(slot, new Set(), made);
  assert.match(label, /tick after sending/);
  assert.equal(sent, undefined);
});
