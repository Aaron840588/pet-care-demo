import test from 'node:test';
import assert from 'node:assert/strict';
import { afterAcknowledgement, captureRevision, needsCreateCheck, readSession, sameDraft } from './draftCleanup.js';
import { settleWrite } from './offlineWrite.js';

test('queued invoices and bookings retain drafts until acknowledgement', async () => {
  for (const success of [true, false]) {
    const { promise, resolve, reject } = Promise.withResolvers();
    let removed = false;
    const saved = settleWrite(promise, { isOnline: () => false });
    assert.equal(await saved, 'queued');
    const cleanup = afterAcknowledgement(promise, () => { removed = true; });
    assert.equal(removed, false);
    if (success) resolve();
    else reject(new Error('simulated late rejection'));
    assert.equal(await cleanup, success);
    assert.equal(removed, success);
  }
});

test('late cleanup respects newer edits, other users and older draft formats', () => {
  const row = { scope: 'a/invoice', updated: 42, revision: 'new' };
  assert.ok(!sameDraft(row, 'b/invoice', 'new'));
  assert.ok(!sameDraft(row, row.scope, 'old'));
  assert.ok(!sameDraft(row, row.scope, 42));
  assert.ok(sameDraft(row, row.scope, 'new'));
  assert.ok(sameDraft({scope: row.scope, updated: 42}, row.scope, 42));
});

test('queued draft writes and cleanup follow the recovery key even if it changed while waiting', () => {
  const session = { key: 'original' };
  const pending = [];
  const store = { get(key) {
    const request = { result: key + ' text' };
    pending.push(request);
    return request;
  } };
  const seen = [];
  const result = readSession(store, session, (row, key) => seen.push([row, key]));
  session.key = 'recovery';
  pending.shift().onsuccess();
  assert.deepEqual(seen, []);
  pending.shift().onsuccess();
  assert.deepEqual(seen, [['recovery text', 'recovery']]);
  assert.deepEqual(result.result, { key: 'recovery', row: 'recovery text' });
});

test('a delayed report export cannot clear a different draft, new text or incoming photos', () => {
  const generation = {current:1}, photos = {current:1};
  const first = captureRevision(generation, photos);
  assert.equal(first(),true);
  generation.current++;
  assert.equal(first(),false);
  const second = captureRevision(generation, photos);
  photos.current++;
  assert.equal(second(),false);
});

test('only a fresh unshared draft can take the offline batch path', () => {
  const row = {scope:'owner/invoice',revision:'r'};
  assert.equal(needsCreateCheck(row,row.scope,'r'),false);
  for (const changed of [{...row,shared:true}, {...row,revision:'other'}, {...row,scope:'other'}, undefined]) {
    assert.equal(needsCreateCheck(changed,row.scope,'r'),true);
  }
});

test('after a restart only the exact queued creation with a live matching record can go', async () => {
  const { syncedCreation } = await import('./draftCleanup.js');
  const row = {id:'one', scope:'owner/errand', revision:'a', queuedRevision:'a', value:{editingId:null}};
  const ids = new Set(['one']);
  assert.ok(syncedCreation(row, 'owner/errand', 'live', ids));
  for (const state of ['saving','cached','stale','pending','error']) {
    assert.ok(!syncedCreation(row, row.scope, state, ids));
  }
  assert.ok(!syncedCreation(row, 'other/errand', 'live', ids));
  assert.ok(!syncedCreation(row, row.scope, 'live', new Set(['other'])));
  for (const change of [{revision:'b'}, {queuedRevision:null}, {source:'other'}, {shared:true},
    {value:{editingId:'x'}}, {value:{editingDonationId:'x'}}, {value:{editingPetId:'x'}}]) {
    assert.ok(!syncedCreation({...row,...change}, row.scope, 'live', ids));
  }
});
