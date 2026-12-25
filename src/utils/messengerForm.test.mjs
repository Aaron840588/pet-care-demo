import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDateRange } from './dates.js';
import { requestContact } from './tentativeRequests.js';
import { groupPost, messengerForm, parseReply } from './messengerForm.js';

const today = '2026-12-23'; // a Wednesday
const services = [
  { name: 'Basic Visit', price: 200 },
  { name: 'Basic Visit Plus', price: 300 },
  { name: 'Twice a Day', price: 350 },
  { name: 'Overnight', price: 800.5 },
];
const clients = [
  { id: 'c1', name: 'Ann Reyes', contact: '0917 000 0001' },
  { id: 'c2', name: 'Ben Cruz', phone: '+63 918 000 0002' },
  { id: 'c3', name: 'Same Name', contact: '09190000003' },
  { id: 'c4', name: 'same  name', contact: '09190000004' },
  { id: 'c5', name: 'No Phone' },
];
const read = (text, more) => parseReply(text, { today, clients, services, ...more });
const run = (from, to) => generateDateRange(from, to);
const dec28to30 = run('2026-12-28', '2026-12-30'), dec28toJan2 = run('2026-12-28', '2027-01-02');
const dated = (rows, prefix = '') => {
  for (const [text, want, checks = 0] of rows) {
    const got = read(prefix + text);
    assert.deepEqual(got.dates, want, text);
    assert.equal(got.checks.length, checks, text + ' -> ' + got.checks);
  }
};
const unclear = (texts, prefix = '', check = /not clear/) => {
  for (const text of texts) {
    const got = read(prefix + text);
    assert.deepEqual(got.dates, [], text);
    assert.match(got.checks.join('\n'), check, text);
  }
};

test('The form has the exact labels, service names only, and reads back blank', () => {
  const form = messengerForm(services);
  const lines = form.split('\n');
  assert.match(lines[0], /send it back/);
  assert.deepEqual(lines.filter(line => line.endsWith(':')).slice(1), ['Name:', 'Contact number:', 'Pets (name and type):',
    'Dates (e.g. Dec 28 to Jan 2):', 'Service:', 'Address:', 'Notes (food, medicine):']);
  assert.equal(lines.at(-1), 'Services: Basic Visit, Basic Visit Plus, Twice a Day, Overnight');
  assert.doesNotMatch(form, /200|350|800/);
  for (const none of [[], null, undefined, [{}, null, { name: ' ' }]]) assert.doesNotMatch(messengerForm(none), /Services:/);
  assert.deepEqual(read(form), { name: '', contact: '', pets: '', address: '', notes: '', dates: [], dateText: '', service: '',
    serviceText: '', clientId: '', note: '', checks: ['No dates found. Choose them below.'] });
});

test('The group post asks for a private message, without prices or phone numbers', () => {
  const post = groupPost(services);
  assert.match(post, /private message/);
  assert.match(post, /do not put your address or phone number in the comments/);
  assert.doesNotMatch(post, /\d/);
  assert.equal(typeof groupPost(null), 'string');
});

test('A filled form gives every field', () => {
  const answers = { 'Name:': 'Ann  Reyes', 'Contact number:': '0917-000-0001', 'Pets (name and type):': 'Mochi, cat 🐱',
    'Dates (e.g. Dec 28 to Jan 2):': 'Dec 28 to Jan 2', 'Service:': 'overnight', 'Address:': '1 Sample St\nBrgy. Test', 'Notes (food, medicine):': 'Feed at 8am' };
  const text = messengerForm(services).split('\n').map(line => (answers[line] ? `${line} ${answers[line]}` : line)).join('\n');
  assert.deepEqual(read(text), { name: 'Ann Reyes', contact: '0917-000-0001', pets: 'Mochi, cat 🐱', address: '1 Sample St\nBrgy. Test',
    notes: 'Feed at 8am', dates: dec28toJan2, dateText: 'Dec 28 to Jan 2', service: 'Overnight|800.5', serviceText: 'overnight', clientId: 'c1',
    note: 'Pets: Mochi, cat 🐱\nAddress: 1 Sample St\nBrgy. Test\nFeed at 8am', checks: [] });
});

test('Labels are read with common variants, bullets, bold and other separators', () => {
  const variants = {
    name: ['name: Ann', 'FULL NAME : Ann', 'Pangalan - Ann', '*Name:* Ann', '*Name: Ann*', '• Name = Ann', '1. Name: Ann', 'Name\nAnn', '🐾 Name: Ann'],
    contact: ['Phone: 123', 'Number - 123', 'CP: 123', 'CP no.: 123', 'Mobile number= 123', 'Contact number: 123'],
    pets: ['Pet: 2 cats', 'Pets: 2 cats', 'Alaga: 2 cats', 'Pets (name and type) - 2 cats', 'Pets (2 cats):'],
    address: ['Location: x', 'address: x', 'Home address - x'],
    notes: ['Note: x', 'Notes (food, medicine): x', 'Remarks= x'],
    serviceText: ['service: x', 'Serbisyo - x'],
  };
  const want = { name: 'Ann', contact: '123', pets: '2 cats', address: 'x', notes: 'x', serviceText: 'x' };
  for (const [field, texts] of Object.entries(variants)) for (const text of texts) assert.equal(read(text)[field], want[field], text);
  for (const text of ['Petsa: Dec 28-30', 'date= Dec 28-30', 'Dates - Dec 28 - 30', 'Dates (e.g. Dec 28 to Jan 2) Dec 28-30', 'Dates\nDec 28-30',
    'Start date: Dec 28\nEnd date: Dec 30', 'Dates:\nFrom: Dec 28\nTo: Dec 30']) assert.deepEqual(read(text).dates, dec28to30, text);
  const plain = read('Pet-sitting please');
  assert.equal(plain.pets + plain.name, '');
  assert.equal(plain.note, 'Pet-sitting please');
});

test('A one-line form is split only when it holds two or more labels', () => {
  const got = read('Name: Ann Reyes, Contact number: 0917 000 0001, Pets: 2 cats, Dates: Dec 28-30, Service: Overnight');
  assert.deepEqual([got.name, got.contact, got.pets, got.dates, got.service], ['Ann Reyes', '0917 000 0001', '2 cats', dec28to30, 'Overnight|800.5']);
  assert.equal(read('Notes: gate code. Vet name is Dr. Sample').notes, 'gate code. Vet name is Dr. Sample');
});

test('Lines without a label continue the field; chat noise and the form text are ignored', () => {
  const got = read('You sent\nName: Ann Reyes\n10:42 AM\nNotes: dry food\ntwice daily\nService: Overnight\nServices: Basic Visit, Overnight\nSee you po');
  assert.equal(got.notes, 'dry food\ntwice daily');
  assert.equal(got.note, 'dry food\ntwice daily\nSee you po');
  assert.equal(got.service, 'Overnight|800.5');
  // A pet's name must not replace the client's.
  const pet = read('Name: Ann Reyes\nPets:\nName: Mochi\nType: cat');
  assert.equal(pet.name, 'Ann Reyes');
  assert.equal(pet.pets, 'Name: Mochi\nType: cat');
});

test('The same label twice: equal values once, different values are kept in the note', () => {
  assert.deepEqual(read('Name: Ann\nName: ann\nDates: Dec 28-30').checks, []);
  const got = read('Name: Ann\nAddress: A St\nAddress: B St\nDates: Dec 28-30');
  assert.equal(got.address, 'A St');
  assert.match(got.note, /Other address: B St/);
  assert.equal(got.checks.length, 1);
  assert.deepEqual(read('Dates: Dec 28-30\nDates: Dec 28 to Dec 30').dates, dec28to30);
  unclear(['Dates: Dec 28-30\nDates: Dec 28-31', 'Dates: Dec 28-30\nDates: not sure yet']);
});

test('Clear dates are read, in English and Filipino', () => {
  dated([
    ['Dec 28 to Jan 2', dec28toJan2], ['Dec. 28 – Jan. 2', dec28toJan2], ['December 28 hanggang Enero 2', dec28toJan2],
    ['simula Disyembre 28 hanggang Enero 2 po', dec28toJan2], ['from Dec 28 until Jan 2', dec28toJan2], ['Dec 28 through Jan 2', dec28toJan2],
    ['28 Dec - 2 Jan', dec28toJan2], ['Dec 28 -\nJan 2', dec28toJan2],
    ['Dec 28-30', dec28to30], ['Dec28-30', dec28to30], ['28-30 December 2026', dec28to30], ['Dec 28th to 30th', dec28to30], ['ika-28 hanggang 30 ng Dis', dec28to30],
    ['Dec 28, 29 & 30', dec28to30], ['Dec 28, 28, 29, 30', dec28to30], ['Dec 28 to 30 (3 days)', dec28to30], ['Dec 28-30, 2 nights', dec28to30],
    ['Dec 28, 30 and Jan 2', ['2026-12-28', '2026-12-30', '2027-01-02']], ['Dec 28 at 30', ['2026-12-28', '2026-12-30']],
    ['28 and 30 Dec', ['2026-12-28', '2026-12-30']], ['Jan 5 and Dec 28', ['2026-12-28', '2027-01-05']], ['- Dec 28\n- Dec 30', ['2026-12-28', '2026-12-30']],
    ['Agosto 10 at 12', ['2027-08-10', '2027-08-12']],
    ['12/28/2026', ['2026-12-28']], ['28/12/2026', ['2026-12-28']], ['12/28', ['2026-12-28']], ['5/5/2027', ['2027-05-05']], ['2026-12-28', ['2026-12-28']],
    ['2026-12-28 to 2027-01-02', dec28toJan2], ['12/28-30', dec28to30],
    ['today', [today], 1], ['tomorrow', ['2026-12-24'], 1], ['bukas hanggang Dec 26', run('2026-12-24', '2026-12-26'), 1],
    ['Mon Dec 28', ['2026-12-28']], ['Dec 28 (Mon) to Dec 30 (Wed)', dec28to30], ['Lunes, Dec 28', ['2026-12-28']], ['May 2', ['2027-05-02']],
  ], 'Dates: ');
  for (const [i, month] of 'Enero Pebrero Marso Abril Mayo Hunyo Hulyo Agosto Setyembre Oktubre Nobyembre Disyembre'.split(' ').entries()) {
    assert.deepEqual(read(`Petsa: ${month} 5`, { today: '2027-01-01' }).dates, [`2027-${String(i + 1).padStart(2, '0')}-05`]);
  }
});

test('Years roll over and written years cover the days beside them', () => {
  dated([['Jan 2', ['2027-01-02']], ['Dec 31 to Jan 1', run('2026-12-31', '2027-01-01')], ['Dec 28 2026 to Jan 2', dec28toJan2], ['Dec 28 to Jan 2, 2027', dec28toJan2],
    ['Dec 28 to 30, 2026', dec28to30], ['Dec 28, 30, 2026', ['2026-12-28', '2026-12-30']], ['Jan 1 to Apr 30 2027', run('2027-01-01', '2027-04-30')],
    ['Dec 23', [today]]], 'Dates: ');
  assert.deepEqual(read('Dates: Feb 28 to Mar 1', { today: '2028-02-01' }).dates, ['2028-02-28', '2028-02-29', '2028-03-01']);
});

test('Readable dates that still need a look keep the dates and add a check', () => {
  dated([['Dec 22', ['2027-12-22'], 1], ['1/5/2027', ['2027-01-05'], 1], ['1/5 to 1/7', run('2027-01-05', '2027-01-07'), 1]], 'Dates: ');
  assert.match(read('Dates: Dec 22').checks[0], /Check the year/);
  assert.match(read('Dates: 1/5').checks[0], /Check the month and day: “1\/5” was read as January 5, 2027/);
});

test('Anything uncertain in Dates gives no dates and a check', () => {
  unclear(['next week', 'Dec 28 or maybe 30', 'Dec 28 or 29', 'Dec 28?', 'maybe Dec 28', 'Feb 30', 'Feb 29', 'Nov 31 to Dec 2', 'Dec 30 to 28', 'Dec 28 to 2',
    'Jan 5 2027 to Jan 2 2027', '28th', '28-30', 'Dec', 'Dec 2026', 'Dec 28 onwards', 'starting Dec 28', 'until Jan 2', 'Dec 28 to', 'Dec 28 30', 'Dec 28/29',
    'Dec 28 - 29 - 30', 'Dec 28-30 Jan', 'Dec 28-30 except 29', 'Dec 28, ay 29 pala', 'cancel Dec 28', 'not Dec 28', 'Dec 28-30 every other day', 'Dec 28 and next week',
    'Dec 28 for 3 nights', 'Dec 28 for 3 days', 'Dec 28-30 (5 days)', 'Tue Dec 28', 'Mon and Wed', 'Dec 28 to Jan 2 Mon Wed Fri', 'Mondays Dec 28 to Jan 30',
    'Dec 5 at 8', 'Dec 2 cats', 'Dec 1-3 cats', 'Jan 5, 6, 8 cats', 'may 2 cats', '13/13/2026', 'Dec 20, 28', 'Dec 28\n- Jan 2', 'Dec 28\nJan 2', 'Dec 28 / Jan 2'], 'Dates: ');
  unclear(['Dec 1 2026', 'Dec 28 to Jan 2, 2026', '12/01/2026 to 12/28/2026', '2020-01-01'], 'Dates: ', /already passed/);
  unclear(['Dec 20 to 26', 'Dec 20 to Jan 2'], 'Dates: ', /already started/);
  unclear(['Jan 1 to May 1 2027', 'Dec 28 to Jun 30'], 'Dates: ', /More than 120 days/);
  const got = read('Name: Ann\nDates: next week');
  assert.equal(got.dateText, 'next week');
  assert.match(got.note, /Dates: next week/);
  assert.deepEqual(got.checks, ['Dates not clear: “next week”. Choose them below.']);
});

test('Clock times and counts never become dates', () => {
  dated([['Dec 28 8am to Dec 30 5pm', dec28to30], ['Dec 28-30, 8am and 5pm', dec28to30], ['Dec 28-30 10:30', dec28to30], ['Dec 28, 8 to 10am', ['2026-12-28']],
    ['Dec 28 at 8am', ['2026-12-28']], ['Dec 28-30 from 8:00 to 9:00', dec28to30], ['Dec 28, 2 cats', ['2026-12-28']], ['Dec 28-30, 2 visits a day', dec28to30]], 'Dates: ');
  unclear(['Dec 1 8am - 5', 'Dec 28 10:30 to 11', 'Dec 8 to 10 pm'], 'Dates: ');
  assert.match(read('Dates: Dec 28-30, 2 visits a day').note, /2 visits a day/);
  for (const text of ['8am', 'feed at 10:30', '2 cats 8-10am', 'Notes: 8:00 AM and 6 pm']) assert.deepEqual(read(text).dates, [], text);
});

test('The example inside the Dates label is never read as an answer', () => {
  for (const text of ['Dates (e.g. Dec 28 to Jan 2):', 'Dates (eg Dec 28 to Jan 2)', 'Dates e.g. Dec 28 to Jan 2:', 'Dates (e.g. Dec 28 to Jan 2']) assert.deepEqual(read(text).dates, [], text);
  assert.deepEqual(read('Dates (e.g. Dec 28 to Jan 2):\nJan 5').dates, ['2027-01-05']);
});

test('A free message gives dates when certain and keeps the whole message', () => {
  const text = 'Hi po, pa-petsit Dec 28-30, 2 cats';
  assert.deepEqual(read(text), { name: '', contact: '', pets: '', address: '', notes: '', dates: dec28to30, dateText: 'Dec 28-30', service: '', serviceText: '',
    clientId: '', note: text, checks: ['Check the dates: “Dec 28-30” was read as December 28, 2026 to December 30, 2026.'] });
  // Always asks for a look: no word list catches every way to say something else.
  dated([
    ['Hello! Are you available Dec 28 to Jan 2? I have 2 cats and 1 dog.', dec28toJan2], ['Merry Christmas po! Petsit sana Dec 28-30', dec28to30],
    ['From: Dec 28\nTo: Jan 2', dec28toJan2], ['Baka pwede po Dec 28-30', dec28to30], ['Petsit Dec 28-30 from 8am to 5pm. Blk 5 Lot 12', dec28to30],
    ['Dec 28-30 po, text me at 0917 000 0009', dec28to30], ['pa-petsit po bukas', ['2026-12-24']], ['Hi, I am April. Petsit Dec 28-30', dec28to30],
    ['Dec 28 and 30 for 2 cats', ['2026-12-28', '2026-12-30']], ['Ann\nToday at 9:14 PM\nDec 28-30 po', dec28to30], ['petsit po May 5 to 7', run('2027-05-05', '2027-05-07')],
  ].map(row => [...row, 1]));
});

test('A free message with any doubt gives no dates', () => {
  unclear(['Leaving Dec 28, back Jan 2', 'Alis kami Dec 28', 'balik namin Jan 2', 'my birthday is Dec 28', 'Dec 28-30 po. baka hanggang 31', 'Dec 28-30. Pati 31 sana',
    'Dec 28-30 po\nay sorry Dec 29-31 pala', 'Dec 28-30. Skip 29', 'Dec 28 or 30', 'Petsit Dec 28 and 30 cats', 'sitter Dec 28, 5 Sample St', 'Jan 2 & 3 fluffy cats',
    'Jan 2 petsit for one week', 'Every Monday from Dec 28 to Jan 30', 'Mondays from Dec 28 to Jan 30', 'Call me Dec 28', 'Can I call you tomorrow', 'Bukas po ba kayo?',
    'next week po sana', 'may 5 po', 'Dec 28 to next week', 'gone 3 days from Dec 28', '1/2 lang po', 'December 2 cats']);
  const none = ['Hi po may 2 cats po ako', 'may aso ako', 'half 1/2 cup daily', '24/7 cam', 'How much po for 2 dogs?', 'DEC 23 AT 10:42 AM\nHi po'];
  unclear(none, '', /^No dates found\. Choose them below\.$/);
  // Labelled reply without Dates: look in the unlabelled lines only.
  assert.deepEqual(read('Petsit po Dec 28-30\nName: Ann').dates, dec28to30);
  assert.deepEqual(read('Name: Ann\nNotes: vet visit was Dec 28').dates, []);
});

test('Service matches only one saved service', () => {
  for (const [typed, want] of [['basic visit', 'Basic Visit|200'], ['Basic-Visit (₱200)', 'Basic Visit|200'], ['basic visit plus - 300', 'Basic Visit Plus|300'],
    ['twice a day po', 'Twice a Day|350'], ['2x a day', 'Twice a Day|350'], ['OVERNIGHT 🙏', 'Overnight|800.5']]) assert.equal(read('Service: ' + typed).service, want, typed);
  for (const typed of ['visit', 'basic', 'Basic Visit or Overnight', 'Basic Visit and Overnight', 'not overnight', 'grooming', '???', 'a']) {
    const got = read('Dates: Dec 28\nService: ' + typed);
    assert.equal(got.service, '', typed);
    assert.equal(got.serviceText, typed);
    assert.equal(got.checks.length, 1, typed);
    assert.match(got.note, /^Service: /, typed);
  }
  assert.deepEqual(read('Dates: Dec 28\nService:').checks, []);
  const twice = [{ name: 'Twice a day visit', price: 1 }, { name: 'Twice a day walk', price: 2 }];
  assert.equal(read('Service: twice a day', { services: twice }).service, '');
  assert.equal(read('Service: Overnight', { services: [{ name: 'Overnight', price: 1 }, { name: 'Overnight', price: 2 }] }).service, '');
});

test('A client is chosen only when name and phone agree', () => {
  const who = (name, contact = '') => read(`Name: ${name}\nContact number: ${contact}\nDates: Dec 28`);
  assert.equal(who(' ann   REYES ').clientId, 'c1');
  assert.equal(who('Ann Reyes', '+63 917-000-0001').clientId, 'c1');
  assert.equal(who('No Phone', '0999 000 0000').clientId, 'c5');
  assert.equal(who('Same Name', '09190000004').clientId, 'c4');
  assert.equal(who('', '0918 000 0002').clientId, 'c2');
  const nickname = who('Benny', '0918 000 0002');
  assert.equal(nickname.clientId, 'c2');
  assert.equal(nickname.checks.length, 1);
  for (const [name, contact] of [['Ann Reyes', '0918 000 0002'], ['Ann Reyes', '0999 000 0000'], ['Same Name', '']]) {
    const got = who(name, contact);
    assert.equal(got.clientId, '', name + contact);
    assert.equal(got.checks.length, 1, name + contact);
  }
  const fresh = who('New Person', '0999 000 0000');
  assert.equal(fresh.clientId, '');
  assert.deepEqual(fresh.checks, []);
  const shared = [...clients, { id: 'c6', name: 'Other', contact: '09170000001' }];
  assert.equal(read('Contact: 09170000001', { clients: shared }).clientId, '');
});

test('Name and contact are one short line, with the full text kept', () => {
  const got = read('Contact:\n0917 000 0001\n0918 000 0009\nName: Ann\nReyes');
  assert.equal(got.contact, '0917 000 0001 0918 000 0009');
  assert.equal(got.name, 'Ann Reyes');
  const long = 'x'.repeat(79) + '😀 tail';
  const cut = read('Name: ' + long + '\nDates: Dec 28');
  assert.equal(cut.name, 'x'.repeat(79));
  assert.ok(cut.note.includes(long));
  assert.equal(cut.checks.length, 1);
});

test('The note never holds a line that looks like the saved contact', () => {
  for (const text of ['Contact: 0917 000 0001\nContact: 0918 000 0009', 'Notes: x\n contact : 0918 000 0009', 'Pets: cat\nName: A\nContact: 1\nContact: 2']) {
    const { note } = read(text);
    assert.equal(requestContact(note), '', text);
    assert.doesNotMatch(note, /^\s*contact\s*:/im, text);
  }
  assert.match(read('Contact: 0917 000 0001\nContact: 0918 000 0009').note, /^Other contact: 0918 000 0009$/m);
});

test('Hidden characters are removed and emoji stay whole', () => {
  const family = '👩\u200D👧 🏳️\u200D🌈 👩🏽\u200D⚕️';
  const got = read(`\uFEFFNa\u200Bme:\u202E Ann\u0000\r\nPets: ${family}\rNotes: a\u200Db\tc`);
  assert.equal(got.name, 'Ann');
  assert.equal(got.pets, family);
  assert.equal(got.notes, 'ab c');
  const edge = read('x'.repeat(3999) + '😀 more');
  assert.equal(edge.note, 'x'.repeat(3999));
  assert.match(edge.checks[0], /first 4000 characters/);
});

test('Any input is safe and quick', () => {
  const empty = read('');
  for (const value of [null, undefined, 7, {}, [], '   \n']) assert.deepEqual(read(value), empty);
  assert.deepEqual(empty.checks, []);
  assert.equal(parseReply('Name: Ann').name, 'Ann');
  assert.doesNotThrow(() => parseReply('Name: Ann\nService: x', { today: 'bad', clients: [null, {}, 3], services: [null, {}] }));
  const started = performance.now();
  for (const piece of ['a', ' ', '\n', '1', '1 ', '1,', '-', '(', '*', 'Name (', 'Name:', 'Dec 28 ', 'Dates: Dec 28 to ', '1 na po ', '😀', '\u200D', '10:30 to ']) {
    const got = read(piece.repeat(Math.ceil(1e6 / piece.length)));
    assert.deepEqual(got.dates, [], piece);
    assert.ok(got.checks.length, piece);
  }
  assert.ok(performance.now() - started < 5000);
});

test('Messages that once gave wrong dates or lost text', () => {
  const unclear = text => { const got = read(text); assert.deepEqual(got.dates, [], text); assert.ok(got.checks.length, text); };
  [
    'Dates: Dec 28 8:00 AM\nJan 2 5:00 PM', 'Check in: Dec 28\nCheck out: Dec 30\nCheck in: Jan 5\nCheck out: Jan 7',
    'Need sitter Dec 28 pm until Jan 2 am', 'Can we move Dec 28 to Jan 2', 'Petsit Dec 28 to Jan 2 no longer needed', 'Petsit between Dec 28 and Jan 2',
    'Petsit Dec 28 onwards', 'Petsit Dec 28 for a few days', 'Petsit po, malapit sa may 7-11', "I'll send the pet details tomorrow",
    'Dates: 27/12/2026 - 02/01/2027',
  ].forEach(unclear);
  // A changed mind outside the Dates line asks for a look.
  assert.match(read('Dates: Dec 28-30\nNotes: Ay sorry Dec 29-31 na lang pala').checks.join(), /Another date or change is in the note/);
  assert.match(read('Dates: Dec 28-30\nNotes: check in 12/29/2026').checks.join(), /Another date/);
  assert.deepEqual(read('Name: Lia\nDates: Dec 28-30\nNotes: may 2 cats, wet food 2x a day').checks, []);
  for (const change of ['Notes: Make it 29 to 31', 'Notes: Hindi na po matutuloy', 'Notes: bukas na po sana start', 'Notes: 29-31 na lang po',
    'Notes: except Sunday', 'Address: 12 Sample St\nAy Dec 29-31 na lang pala']) {
    assert.match(read('Dates: Dec 28-30\n' + change).checks.join(), /Another date or change/, change);
  }
  for (const plain of ['Change water daily', 'Sorry for the messy house', 'may 2 litter boxes', 'feed 2-3 times', 'vet clinic is open on Sunday']) {
    assert.deepEqual(read('Name: Lia\nDates: Dec 28-30\nNotes: ' + plain).checks, [], plain);
  }
  unclear('Dates:\nDEC 23 AT 10:42 AM\nDec 28 to 30');
  // "bukas" depends on the day it was sent.
  assert.match(read('Dates: bukas').checks.join(), /“bukas” was read as December 24, 2026/);
  for (const text of ['no overnight, visit lang', 'wag overnight', 'overnight o basic visit', 'Basic Visit / overnight']) {
    const got = read('Service: ' + text);
    assert.equal(got.service, '', text);
    assert.ok(got.checks.some(line => line.includes('Service not matched')), text);
  }
  assert.match(read('Notes: allergic to some food (e.g. chicken, beef)').note, /chicken, beef/);
  assert.match(read('Notes: medicine times:\n8:00 am\n8:00 pm').note, /8:00 am\n8:00 pm/);
  assert.match(read('Notes: Insulin\n7:00 AM').note, /7:00 AM/);
  assert.doesNotMatch(read('Notes: likes to play\n10:42 AM').note, /10:42/);
  const list = 'Services: Basic Visit, Basic Visit Plus, Twice a Day, Overnight';
  assert.equal(read('Service:\n' + list).serviceText, '');
  const marked = read('Service:\n' + list + ' ✅');
  assert.match(marked.note, /Overnight ✅/);
  assert.match(marked.checks.join(), /Service not matched/);
  // A saved client's booking has no contact field.
  assert.match(read('Name: Ben Cruz\nContact: FB messenger only').note, /Other contact: FB messenger only/);
  assert.match(read('Name: Ann Reyes\nContact: 0917 000 0001 / 0917 000 0009').note, /Other contact: .*0009/);
  assert.equal(read('Name: Ann Reyes\nContact: 0917 000 0001').note, '');
});
