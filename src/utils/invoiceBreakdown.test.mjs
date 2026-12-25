import test from 'node:test';
import assert from 'node:assert/strict';
import { calcSavedLine, otherCharges } from './calculations.js';
import { peso, pesoOrDash } from './peso.js';
import { NOTES, LATEST, linesSince } from './whatsNew.js';

test('breakdown shows a dash, not NaN, for an old line missing its rate', () => {
  const c = calcSavedLine({ customName: 'Basic Visit', days: 3 });
  assert.equal(pesoOrDash(c.rate), '—');
  assert.equal(pesoOrDash(c.finalAmount), '—');
  assert.equal(pesoOrDash(''), '—');
  assert.equal(pesoOrDash(null), '—');
  assert.equal(pesoOrDash(1500), '1,500');
  assert.equal(pesoOrDash(0), '0');
  assert.equal(pesoOrDash(520.5), peso(520.5));
});

test('breakdown amounts match the saved line math (discounts and errands)', () => {
  const visit = calcSavedLine({ customName: 'Twice-a-day Visit', days: 5, customRate: '350', discountMode: 'rate_flat', discountValue: 50, isErrand: false });
  assert.deepEqual([visit.baseAmount, visit.finalAmount, visit.displayRate], [1750, 1500, 300]);
  const errand = calcSavedLine({ customName: 'Errands', isErrand: true, amount: 520.5 });
  assert.deepEqual([errand.finalAmount, errand.discountAmount], [520.5, 0]);
});

test("What's new shows only lines the sitter hasn't dismissed", () => {
  const all = NOTES.flatMap(note => note.lines);
  assert.deepEqual(linesSince(null), all);
  assert.deepEqual(linesSince('unknown-old-id'), all);
  NOTES.forEach((note, i) => assert.deepEqual(linesSince(note.id), NOTES.slice(i + 1).flatMap(row => row.lines)));
  assert.deepEqual(linesSince(LATEST), []);
});

test('a higher total the sitter typed is explained by one more line, a lower one is not', () => {
  const lines = [{ customName: 'Basic Visit', customRate: '350.50', days: 2, isErrand: false }, { customName: 'Cat food', amount: 99, isErrand: true }];
  assert.equal(otherCharges(800, lines), 0);
  assert.equal(otherCharges('1000.25', lines), 200.25);
  assert.equal(otherCharges(700, lines), 0);
  assert.equal(otherCharges(700, []), 0);
  assert.equal(otherCharges(500, [{ customName: 'Old line without a rate', days: 1 }, lines[1]]), 401);
});
