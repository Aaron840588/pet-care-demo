import test from 'node:test';
import assert from 'node:assert/strict';
import { changeReminder } from './daySafety.js';
import { makeBackup, parseBackup } from './backup.js';
import { dateLabel, dueReminders, sortReminders } from './datedReminders.js';

const today = '2027-03-10';
const rows = [{ id: 'plain' }, { id: 'done', done: true, date: '2027-03-01' }, { id: 'next', date: '2027-03-20' },
  { id: 'today', date: today }, { id: 'late', date: '2027-03-02' }, { id: 'odd', date: 'soon' }];
const ids = list => list.map(row => row.id);

test('only open reminders whose date has come are due', () => {
  assert.deepEqual(ids(dueReminders(rows, today)), ['late', 'today']);
});

test('dated reminders come first and old ones keep their order', () => {
  assert.deepEqual(ids(sortReminders(rows)), ['late', 'today', 'next', 'plain', 'odd', 'done']);
  assert.deepEqual(ids(sortReminders([{ id: 'b' }, { id: 'a' }, { id: 'c', done: true }, { id: 'd' }])), ['b', 'a', 'd', 'c']);
});

test('dates read as words', () => {
  assert.equal(dateLabel(today, today), 'Today');
  assert.equal(dateLabel('2027-03-11', today), 'Tomorrow');
  assert.match(dateLabel('2027-03-02', today), /^Late · /);
  assert.equal(dateLabel(undefined, today), '');
});

test('the date is kept with its text while typing, saving and recovering', () => {
  const typed = changeReminder({ text: 'vet', pending: {} }, { type: 'date', date: '2027-03-20' });
  assert.deepEqual(typed, { text: 'vet', pending: {}, date: '2027-03-20' });
  assert.equal(changeReminder(typed, { type: 'edit', previous: 'vet', text: 'vets' }).date, '2027-03-20');
  const sent = changeReminder(typed, { type: 'submit', id: 'x', text: 'vet' });
  assert.deepEqual(sent, { text: '', pending: { x: 'vet' }, dates: { x: '2027-03-20' } });
  assert.deepEqual(changeReminder(sent, { type: 'recover', id: 'x' }), typed);
  assert.deepEqual(changeReminder(sent, { type: 'confirmed', ids: ['x'] }), { text: '', pending: {} });
  assert.deepEqual(changeReminder(typed, { type: 'date', date: '' }), { text: 'vet', pending: {} });
});

test('a backup keeps the date, and old reminders stay without one', () => {
  const reminders = [{ id: 'a', text: 'vet', done: false, date: '2027-03-20' }, { id: 'b', text: 'litter', done: false }];
  const empty = { clients: [], bookings: [], invoices: [], errands: [], ownPets: [], donations: [] };
  assert.deepEqual(parseBackup(makeBackup({ ...empty, reminders }, [])).reminders, reminders);
});
