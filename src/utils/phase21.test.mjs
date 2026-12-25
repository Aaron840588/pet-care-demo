import test from 'node:test';
import assert from 'node:assert/strict';
import { noteField, petsFromText, petsLine } from './petsFromText.js';
import { confirmationMessage, dateList, openDatesMessage, priceMessage } from './bookingMessages.js';

const line = (text, strict = true) => petsLine(petsFromText(text, strict));

test('pets from a reply are read only when every part is clearly a name', () => {
  assert.equal(line('Mochi (cat), Luna (dog)'), 'Mochi (cat), Luna (dog)');
  assert.equal(line('Mochi, cat 🐱'), 'Mochi (cat)');
  assert.equal(line('Mochi and Luna, both cats'), 'Mochi (cat), Luna (cat)');
  assert.equal(line('Bantay - aso; Muning - pusa'), 'Bantay (dog), Muning (cat)');
  assert.equal(line('Señor Mittens, Ñino at Coco'), 'Señor Mittens, Ñino, Coco');
  assert.equal(line('Mochi: Persian cat'), 'Mochi (cat)');
  for (const text of ['2 cats', 'cat', '2 cats named Mochi and Luna', 'Mochi, needs medicine', 'Mochi (needs insulin)', 'my dog is 3 years old',
    'none', 'Mochi 2', '', undefined, 'a cat and a dog', 'Mochi (cat and dog)']) assert.equal(line(text), '', String(text));
});

test('what the sitter types themselves is always kept', () => {
  assert.equal(line('Mochi 2, Luna (dog)', false), 'Mochi 2, Luna (dog)');
  assert.equal(line('Cat of Ana', false), 'Cat of Ana');
  assert.equal(line('Mochi (needs insulin)', false), 'Mochi (needs insulin)');
  assert.deepEqual(petsFromText('Mochi', false), [{ name: 'Mochi' }]);
  assert.deepEqual(petsFromText('Mochi (cat)'), [{ name: 'Mochi', icon: 'cat', type: 'Cat', color: '#d4823a' }]);
  assert.deepEqual(petsFromText(' , ; '), []);
});

test('the note gives one line per field', () => {
  const notes = 'Contact: 0917 000 0001\nPets: Mochi, cat\nAddress: 1 Sample St\nBrgy. Test\nFeed at 8am';
  assert.equal(noteField(notes, 'Pets'), 'Mochi, cat');
  assert.equal(noteField(notes, 'Address'), '1 Sample St');
  assert.equal(noteField('Other Pets: x', 'Pets'), '');
  assert.equal(noteField(undefined, 'Pets'), '');
});

test('dates read as short ranges across months and years', () => {
  assert.equal(dateList(['2026-12-28']), 'Dec 28');
  assert.equal(dateList(['2026-12-30', '2026-12-28', '2026-12-29', '2026-12-29']), 'Dec 28 to 30');
  assert.equal(dateList(['2026-12-31', '2027-01-01', '2027-01-05']), 'Dec 31 to Jan 1, Jan 5');
  assert.equal(dateList(['bad', '']), '');
});

test('messages state only what is known', () => {
  assert.equal(priceMessage({ name: 'Ana', dates: ['2026-12-28', '2026-12-29'], service: 'Basic Visit|250', total: 500 }),
    'Hi Ana! For Dec 28 to 29 (2 days), Basic Visit is ₱250 a day, ₱500 in total. Would you like me to hold these dates? 🐾 — Your sitter');
  assert.equal(priceMessage({ name: '', dates: ['2026-12-28'], service: 'Basic Visit|250', total: 250 }),
    'Hi! For Dec 28 (1 day), Basic Visit is ₱250. Would you like me to hold these dates? 🐾 — Your sitter');
  assert.equal(confirmationMessage({ clientName: 'Ana', total: 0, startDate: '2026-12-28', endDate: '2026-12-29', service: 'Basic Visit|250' }),
    'Hi Ana! Your booking is confirmed. 🐾\nDates: Dec 28 to 29\nService: Basic Visit\nThank you! — Your sitter');
  assert.match(confirmationMessage({ clientName: 'Ana', total: 1250.5, daySchedule: [{ date: '2026-12-28', service: 'A|1' }, { date: '2026-12-30', service: 'B|1' }] }),
    /Dates: Dec 28, Dec 30\nService: A \+ B\nTotal: ₱1,250\.50/);
  assert.equal(openDatesMessage(['2026-12-28']), 'Hi! I am still open on these dates: Dec 28. Which ones do you need? 🐾 — Your sitter');
});
