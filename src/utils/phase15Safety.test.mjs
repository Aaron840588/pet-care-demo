import test from 'node:test';
import assert from 'node:assert/strict';
import { hasBookingHistory } from './daySafety.js';
import { prepRevision } from './planner.js';
import { profileOf, profilePatch } from './clientNotes.js';
import { paymentMatches } from './visitProgress.js';

test('failed or incomplete local report scans block linking', () => {
  const blocked = storage => hasBookingHistory({ id: 'b' }, [], 'owner', storage);
  const fail = () => { throw Error('denied'); };
  for (const storage of [null, { get length() { return fail(); } }, { length: 1, key: fail },
    { length: 1, key: () => null }]) assert.equal(blocked(storage), true);
  assert.equal(blocked({ length: 0 }), false);
});

test('Phase 14 prep signature remains recognizable without ignoring changed instructions', () => {
  const date = '2026-12-21';
  const row = { booking: { id: 'b', clientId: 'c', status: 'active', daySchedule: [
    { date, service: 'Basic', specialNeedsNote: 'Extra water' }] },
    client: { name: 'Sam', contact: '123' }, visits: 1, times: [] };
  const old = JSON.stringify([date,'b','c','active',1,[],null,null,'Basic',null,null,'Sam',null,null,null,null,null,null,null]);
  assert.equal(prepRevision(row,date,true),old);
  assert.notEqual(prepRevision(row,date),old);
  row.booking.notes = 'Changed';
  assert.notEqual(prepRevision(row,date,true),old);
});

test('key editor opening snapshot protects newer notes but accepts unrelated edits', () => {
  const client = { keyNotes: 'blue' };
  const original = profileOf(client);
  const edit = { ...original, keyNotes: 'red' };
  assert.throws(() => profilePatch(original,edit,{keyNotes:'green'}),/changed/);
  assert.deepEqual(profilePatch(original,edit,{...client,name:'Sam'}),{keyNotes:'red'});
});

test('Quick Pay opening snapshot rejects intervening changes, deletion and payment undo', () => {
  const opening = { total: 500, paid: 50, tip: 10, paymentRevision: 'a' };
  for (const change of [{total: 600}, {paid: 100}, {tip: 20}, {paymentRevision: 'b'}]) {
    assert.equal(paymentMatches({...opening,...change}, opening), false);
  }
  assert.equal(paymentMatches(undefined,opening),false);
});
