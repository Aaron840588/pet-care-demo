import test from 'node:test';
import assert from 'node:assert/strict';
import { settleWrite } from './offlineWrite.js';

test('settleWrite reports synced, queued and early failures', async () => {
  assert.equal(await settleWrite(Promise.resolve(), { wait: 50 }), 'synced');
  assert.equal(await settleWrite(new Promise(() => {}), { wait: 20 }), 'queued');
  assert.equal(await settleWrite(new Promise(() => {}), { wait: 5000, isOnline: () => false }), 'queued');
  await assert.rejects(settleWrite(Promise.reject(new Error('denied')), { wait: 50 }), /denied/);
});
