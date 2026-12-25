import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsage, USAGE_KEY } from './usageCount.js';
import { INSIDE, KNOWN, OTHER, SCREENS, nameFor, screenId } from './usageNames.js';

const DAY = 86400000;
function setup(start = new Date(2026, 11, 24, 9).getTime()) {
  const kept = new Map(), clock = { t: start };
  const box = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: key => { kept.delete(key); } };
  const open = () => createUsage({ storage: () => box, now: () => clock.t });
  return { kept, clock, box, open, usage: open(), saved: () => JSON.parse(kept.get(USAGE_KEY) || 'null') };
}

test('off by default: nothing is counted or written', () => {
  const { kept, usage } = setup();
  assert.equal(usage.resume(), false);
  usage.show('clients'); usage.tap('Edit', {}); usage.back(); usage.save(); usage.stop();
  assert.equal(kept.size, 0);
  assert.deepEqual(usage.status(), { state: 'off' });
  assert.equal(usage.text(), '');
});

test('counts opens, taps, rough time, quick returns and repeated taps', () => {
  const { clock, usage, saved } = setup();
  assert.equal(usage.start(), true);
  usage.show('dashboard');
  clock.t += 5000; usage.show('clients'); usage.show('clients');
  clock.t += 4000; usage.show('dashboard'); // back within 10 seconds
  clock.t += 3000; usage.show('clients');   // a new visit, not a second return
  clock.t += 20000; usage.show('dashboard');
  const button = {};
  usage.tap('Remind', button); clock.t += 800; usage.tap('Remind', button); clock.t += 800; usage.tap('Remind', button);
  clock.t += 100; usage.tap('Remind', {}); // the same name on another button
  const month = {};
  usage.tap('Next month', month); usage.tap('Next month', month);
  clock.t += 3600000; usage.back();
  usage.save();
  const day = saved().days[1];
  assert.deepEqual(day.open, { Today: 3, Clients: 2 });
  assert.deepEqual(day.quick, { 'Today > Clients': 1 });
  assert.deepEqual(day.taps, { Today: { Remind: 4, 'Next month': 2 } });
  assert.deepEqual(day.again, { 'Today: Remind': 1 });
  assert.equal(day.secs.Clients, 24);
  assert.equal(day.secs.Today, 5 + 3 + 2 + 60, 'an hour without a tap counts for a minute');
  assert.deepEqual(day.back, { Today: 1 });
});

test('goes on after a restart and stops by itself after seven days', () => {
  const { clock, open, usage, saved } = setup();
  usage.start(); usage.show('dashboard'); usage.tap('Edit', {}); usage.save();
  clock.t += 2 * DAY;
  const again = open();
  assert.equal(again.resume(), true);
  assert.deepEqual(again.status(), { state: 'on', day: 3, some: true });
  again.show('schedule'); again.tap('Edit', {}); again.save();
  assert.deepEqual(Object.keys(saved().days), ['1', '3']);
  clock.t += 5 * DAY;
  again.tap('Edit', {});
  assert.equal(again.isOn(), false);
  assert.equal(saved().end, saved().start + 7 * DAY);
  assert.equal(saved().days[3].taps.Schedule.Edit, 1, 'nothing is counted after the end');
  assert.deepEqual(open().status(), { state: 'done', some: true });
  assert.equal(open().resume(), false);
  again.remove();
  assert.deepEqual(again.status(), { state: 'off' });
});

test('stopping at once leaves nothing behind', () => {
  const { kept, usage } = setup();
  usage.start(); usage.show('settings'); usage.stop();
  assert.equal(kept.size, 0);
});

test('damaged, blocked or full storage never throws', () => {
  for (const text of ['{', 'null', '[]', '{"v":1}', '{"v":1,"start":5,"days":null}', '{"v":9,"start":5,"days":{}}']) {
    const { box, usage } = setup();
    box.setItem(USAGE_KEY, text);
    assert.equal(usage.resume(), false);
    assert.deepEqual(usage.status(), { state: 'off' }, text);
  }
  const blocked = createUsage({ storage: () => { throw new Error('blocked'); } });
  assert.equal(blocked.resume(), false);
  assert.equal(blocked.start(), false);
  blocked.show('clients'); blocked.tap('Edit', {}); blocked.stop(); blocked.remove();
  const { box, usage } = setup();
  usage.start(); usage.show('clients'); usage.tap('Edit', {});
  box.setItem = () => { throw new Error('full'); };
  assert.equal(usage.save(), false);
  assert.equal(usage.isOn(), false, 'a full phone ends the counting');
});

test('a report deleted in another window does not come back', () => {
  const { kept, open, usage } = setup();
  usage.start(); usage.show('clients'); usage.tap('Edit', {}); usage.save();
  open().remove();
  usage.tap('Edit', {}); usage.save();
  assert.equal(kept.size, 0);
  assert.equal(usage.isOn(), false);
});

test('text from the screen never reaches the counts', () => {
  const secret = ['Maria Santos', 'Muning', '12 Sample St, Sample City', '0917 123 4567', '₱1,250', 'Dec 24, 2026', 'Edit Maria Santos',
    'Record ₱1,250', 'Delete Muning', 'Call vet · Dr. Reyes', 'Mark reminder "Buy food for Muning" done', '← Back to Maria Santos',
    'Next report · 2 not ticked Maria Santos · Visit 2', 'Maria Santos · ₱1,250 · 2 due', 'Muning ✓', 'Show more clients (20 of 52)'];
  const { kept, usage } = setup();
  usage.start(); usage.show('clients'); usage.show('Maria Santos');
  for (const text of secret) {
    usage.tap(nameFor(text), {}); // as the app does it
    usage.tap(text, {});          // even when the text is handed over as it is
  }
  usage.save();
  const all = kept.get(USAGE_KEY) + usage.text();
  for (const word of ['Maria', 'Santos', 'Muning', 'Mabini', 'Reyes', '0917', '4567', '1,250', 'food', '2026', '52'])
    assert.equal(all.includes(word), false, word);
  const names = Object.values(JSON.parse(kept.get(USAGE_KEY)).days).flatMap(day => [...Object.keys(day.open), ...Object.values(day.taps).flatMap(Object.keys)]);
  for (const name of names) assert.ok(KNOWN.has(name) || Object.values(SCREENS).includes(name), name);
});

test('known buttons keep one plain name', () => {
  for (const [text, name] of [['+ Add Booking', 'Add booking'], ['Save Changes', 'Save changes'], ['To do (3)', 'To do'],
    ['Unpaid invoices (2) · ₱500 unpaid', 'Unpaid invoices'], ['2 past still open', 'Past still open'], ['Edit Basic Visit', 'Edit'],
    ['Record ₱200 + ₱50 tip', 'Record payment'], ['Upcoming, calendar, totals & pet bios', 'Upcoming, calendar, totals'],
    ['1 finished booking is not invoiced yet', 'Finished, not invoiced yet'], ['Next 3 in Maps', 'Map'], ['Today’s mood · Calm', "Today's mood"],
    ['✓ Sent', 'Mark report sent'], ['Mark Visit 2 report sent', 'Mark report sent'], ['← Clients', 'Back'], ['', ''], ['Buster', ''], [null, '']])
    assert.equal(nameFor(text), name, String(text));
  for (const title of Object.keys(INSIDE)) assert.equal(nameFor(title), title);
  assert.equal(screenId('dashboard', 'Wrap up'), 'wrap-up');
  assert.equal(screenId('schedule', 'Wrap up'), 'schedule');
  for (const id of ['tomorrow', 'week', 'wrap-up']) assert.ok(SCREENS[id]);
});

test('a very busy week stays small', () => {
  const { clock, kept, usage } = setup();
  usage.start();
  for (let day = 0; day < 7; day++) {
    for (const id of Object.keys(SCREENS)) { usage.show(id); for (const name of KNOWN) usage.tap(name, {}); clock.t += 1000; }
    usage.save(); clock.t += DAY - 60000;
  }
  assert.ok(kept.get(USAGE_KEY).length < 200000, String(kept.get(USAGE_KEY).length));
  assert.ok(Object.keys(JSON.parse(kept.get(USAGE_KEY)).days[1].taps.Today).length <= 61);
});

test('the summary is short and plain', () => {
  const { clock, usage } = setup();
  usage.start(); usage.show('dashboard'); usage.tap('Tick a visit', {}); usage.tap('Tick a visit', {}); usage.tap(OTHER, {});
  clock.t += 9000; usage.show('clients'); clock.t += 3000; usage.back(); usage.show('dashboard');
  const text = usage.text();
  for (const line of ['How the app was used: 1 day from Dec 24', '1. Today: opened twice, under a minute', '1. Tick a visit (Today): twice',
    'Today to Clients and back: once', "Phone's Back button: once, most on Clients", 'Busiest hours: 9 am', 'Buttons with no name here: once (Today 1)'])
    assert.ok(text.includes(line), line + '\n' + text);
  assert.match(text, /Opened once or twice: Today, Clients\nNever opened: Tomorrow tab,.*Settings/);
  assert.ok(!text.includes(OTHER));
});
