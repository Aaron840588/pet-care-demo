import test from 'node:test';
import assert from 'node:assert/strict';
import { peso } from './peso.js';

test('peso shows whole pesos plainly and centavos with two digits', () => {
  assert.equal(peso(2800), '2,800');
  assert.equal(peso(1250.5), '1,250.50');
  assert.equal(peso(170.29999999999998), '170.30');
  assert.equal(peso(undefined), '0');
});
