import test from 'node:test';
import assert from 'node:assert/strict';
import { byClientName } from './clientOrder.js';

test('clients sort A–Z, ignoring case and accents, with unnamed clients first', () => {
  const rows = [{ name: 'sarah Smith' }, { name: 'Ate Maria' }, {}, { name: 'Élla' }, { name: 'John Doe' }];
  assert.deepEqual([...rows].sort(byClientName).map(c => c.name), [undefined, 'Ate Maria', 'Élla', 'John Doe', 'sarah Smith']);
});

test('sorting does not drop or change any client', () => {
  const rows = [{ id: 'b', name: 'B', pets: ['x'] }, { id: 'a', name: 'A' }];
  const sorted = [...rows].sort(byClientName);
  assert.equal(sorted.length, 2);
  assert.equal(sorted[1], rows[0]);
});
