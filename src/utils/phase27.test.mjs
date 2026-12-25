import test from 'node:test';
import assert from 'node:assert/strict';
import { stayDates } from './bookingMessages.js';
import { paymentMessage, repeatPlan } from './visitPlanning.js';
import { loadReminded, saveReminded } from './reminded.js';
import { syncMessage } from './liveReads.js';
import { byTime, followTime, otherDayTime, savedTimes, timeNotCopied, timesOnCard, timesToCopy, typedTime } from './visitTimes.js';
import { dayTemplate, resizeVisitSchedule } from './scheduleLogic.js';
import { calcDayTotal } from './calculations.js';

const invoice = { toName: 'Ana', total: 1200, paid: 200 };

test('a payment reminder has the dates and GCash number only when they are known', () => {
  assert.equal(paymentMessage(invoice), 'Hi Ana! A friendly reminder that the remaining balance for pet sitting is ₱1,000. Thank you! — Your sitter');
  assert.equal(paymentMessage(invoice, { dates: 'Dec 3 to 7', gcash: '0917 000 0000' }),
    'Hi Ana! A friendly reminder that the remaining balance for pet sitting (Dec 3 to 7) is ₱1,000. GCash: 0917 000 0000. Thank you! — Your sitter');
  assert.equal(paymentMessage(invoice, { brief: true, gcash: '0917 000 0000' }), 'Hi Ana! The balance for pet sitting is ₱1,000. GCash: 0917 000 0000. Thank you! — Your sitter');
});

test('stay dates stay short, also with many separate days', () => {
  assert.equal(stayDates({ startDate: '2026-12-28', endDate: '2027-01-02' }), 'Dec 28 to Jan 2');
  const days = list => ({ daySchedule: list.map(date => ({ date })) });
  assert.equal(stayDates(days(['2026-12-03', '2026-12-01'])), 'Dec 1, Dec 3');
  assert.equal(stayDates(days(['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07', '2026-12-08'])), 'Dec 1 to Dec 8, 5 days');
  assert.equal(stayDates({}), '');
});

test('reminded dates are kept per person and survive a broken or full note', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  assert.deepEqual(loadReminded('a', storage), {});
  assert.equal(saveReminded('a', 'i1', '2026-12-20', storage), true);
  saveReminded('a', 'i2', '2026-12-21', storage);
  saveReminded('a', 'i1', '2026-12-23', storage);
  assert.deepEqual(loadReminded('a', storage), { i2: '2026-12-21', i1: '2026-12-23' });
  assert.deepEqual(loadReminded('b', storage), {});
  for (let i = 0; i < 400; i++) saveReminded('a', 'x' + i, '2026-12-23', storage);
  const rows = loadReminded('a', storage);
  assert.equal(Object.keys(rows).length, 300);
  assert.equal(rows.x399, '2026-12-23');
  for (const key of data.keys()) data.set(key, 'broken');
  assert.deepEqual(loadReminded('a', storage), {});
  assert.equal(saveReminded('a', 'i', 'd', { ...storage, setItem() { throw new Error('full'); } }), false);
});

test('one connection message, and a banner only when something may be missing', () => {
  const all = state => Object.fromEntries(['clients', 'bookings', 'invoices', 'reminders', 'errands'].map(key => [key, state]));
  const say = (status, feeds, online = true) => syncMessage({ status, online, feeds });
  assert.deepEqual(say('online', all('live')), { failed: false, line: 'Synced', banner: '' });
  assert.deepEqual(say('online', { ...all('live'), bookings: 'saving' }), { failed: false, line: 'Waiting to sync bookings', banner: '' });
  assert.match(say('offline', all('cached')).banner, /^Slow signal\. Showing saved records/);
  assert.match(say('offline', all('cached'), false).banner, /^No signal/);
  assert.match(say('offline', { ...all('cached'), bookings: 'saving' }, false).banner, /changes are saved here/);
  assert.match(say('offline', { ...all('cached'), clients: 'pending' }).banner, /not loaded yet/);
  assert.equal(say('offline', { ...all('cached'), clients: 'pending' }).line, 'Still loading your records…');
  assert.equal(say('connecting', all('pending')).line, 'Still loading your records…');
  assert.equal(say('connecting', all('live')).line, 'Connecting…');
  assert.equal(say('offline', { ...all('live'), invoices: 'error' }).failed, true);
  assert.match(say('offline', { ...all('live'), invoices: 'stale' }).banner, /out of date/);
});

test('a saved time is always somewhere on the card on Today', () => {
  const clock = ['2:00 PM'], two = ['8:00 AM', '5:00 PM'], legacy = ['after lunch'];
  assert.equal(timesOnCard(clock, clock, 1), true, 'one visit with a clock time, not up next');
  assert.equal(timesOnCard(clock, clock, 1, '2:00 PM'), false, 'Up next already says it');
  assert.equal(timesOnCard(two, two, 2), false, 'the two buttons say it');
  assert.equal(timesOnCard(['', '5:00 PM'], ['', '5:00 PM'], 2), false);
  assert.equal(timesOnCard(legacy, [], 1), true);
  assert.equal(timesOnCard(legacy, [], 2, ''), true, 'one text for the whole day');
  assert.equal(timesOnCard(clock, clock, 0), true, 'visit count not chosen yet');
  assert.equal(timesOnCard([], [], 1), false);
});

test('cards go by their first saved time, and keep their order without one', () => {
  const row = (name, ...times) => ({ name, times });
  const rows = [row('Ana'), row('Ben', '2:00 PM'), row('Cy', '', '9:30 AM'), row('Dee', 'after lunch'), row('Eli', '1:00 PM – 2:30 PM'), { name: 'Fe' }];
  assert.deepEqual(byTime(rows).map(r => r.name), ['Cy', 'Eli', 'Ben', 'Ana', 'Dee', 'Fe']);
  assert.equal(rows[0].name, 'Ana');
});

test('moving or extending a booking keeps its visit times', () => {
  const S = 'Basic Visit|300', at = (date, ...visitTimes) => ({ date, service: S, visitTimes });
  const move = (days, from, to) => resizeVisitSchedule(days, from, to, dayTemplate(days)).map(d => [d.date.slice(8), d.visitTimes, d.visitEnds]);
  assert.deepEqual(move([{ ...at('2026-12-24', '09:00'), visitEnds: ['10:00'] }], '2026-12-26', '2026-12-26'), [['26', ['09:00'], ['10:00']]]);
  const same = [at('2026-12-24', '09:00'), at('2026-12-25', '09:00')];
  assert.deepEqual(move(same, '2026-12-24', '2026-12-26').map(d => d[1]), [['09:00'], ['09:00'], ['09:00']]);
  const mixed = [at('2026-12-24', '09:00'), at('2026-12-25', '17:00')];
  assert.deepEqual(move(mixed, '2026-12-28', '2026-12-29').map(d => d[1]), [['09:00'], ['17:00']], 'moved as a whole');
  assert.deepEqual(move(mixed, '2026-12-24', '2026-12-26').map(d => d[1]), [['09:00'], ['17:00'], undefined], 'never guessed');
  const text = [{ date: '2026-12-24', service: S, time: '9AM' }];
  assert.equal(resizeVisitSchedule(text, '2026-12-27', '2026-12-27', dayTemplate(text))[0].time, '9AM');
  // The copies are separate lists, so changing one day leaves the others alone.
  const grown = resizeVisitSchedule(same, '2026-12-24', '2026-12-27', dayTemplate(same));
  assert.notEqual(grown[2].visitTimes, grown[3].visitTimes);
  // A time never changes the price or the number of visits.
  assert.equal(calcDayTotal(grown[3]), 300);
});

test('a time saved on another day of the stay is pointed at, never shown as today', () => {
  const day = (date, ...visitTimes) => ({ date, service: 'Basic Visit|300', ...(visitTimes.length ? { visitTimes } : {}) });
  const stay = days => ({ dateOnly: true, daySchedule: days });
  const b = stay([day('2026-12-23', '09:00'), day('2026-12-24'), day('2026-12-25', '17:00')]);
  assert.deepEqual(otherDayTime(b, '2026-12-24'), { date: '2026-12-23', label: '9:00 AM' });
  assert.equal(otherDayTime(b, '2026-12-23'), null, 'today has its own');
  assert.deepEqual(otherDayTime(stay([day('2026-12-24'), day('2026-12-25', '17:00')]), '2026-12-24'), { date: '2026-12-25', label: '5:00 PM' });
  assert.equal(otherDayTime(stay([day('2026-12-24'), day('2026-12-25')]), '2026-12-24'), null, 'no times at all');
  assert.equal(otherDayTime({ timeText: '9AM', daySchedule: [day('2026-12-24')] }, '2026-12-24'), null);
  assert.equal(otherDayTime({}, '2026-12-24'), null);
});

test('a repeated booking keeps its times, and an unclear older time is never guessed', () => {
  const ONE = 'Basic Visit|200', TWO = 'Twice-a-day Visit|350';
  const day = (date, service, more) => ({ date, service, ...more });
  const booking = { dateOnly: true, startDate: '2026-12-01', endDate: '2026-12-04', daySchedule: [
    day('2026-12-01', TWO, { visitTimes: ['08:00', '17:30'], visitEnds: ['', '18:00'] }),
    day('2026-12-02', TWO, { visitTimes: ['', '17:30'] }),
    day('2026-12-04', ONE, { visitTimes: ['09:00', '20:00'] })] };
  const before = structuredClone(booking), days = repeatPlan(booking, '2027-01-10');
  assert.deepEqual(days.map(d => [d.date, d.visitTimes, d.visitEnds]), [
    ['2027-01-10', ['08:00', '17:30'], ['', '18:00']], ['2027-01-11', ['', '17:30'], undefined],
    ['2027-01-13', ['09:00'], undefined]], 'a hidden extra time is not copied');
  assert.equal(calcDayTotal(days[0]), 350);
  days[0].visitTimes[0] = '10:00';
  assert.deepEqual(booking, before, 'the old booking is never changed');
  // Older bookings with a typed time.
  const old = (time, service = ONE) => ({ startDate: '2026-12-01', endDate: '2026-12-02', timeText: time, service });
  assert.deepEqual(repeatPlan(old('9AM'), '2027-01-10').map(d => d.visitTimes), [['09:00'], ['09:00']]);
  assert.deepEqual(timesToCopy(day('2026-12-01', ONE, { time: '12:05 am' }), {}), { visitTimes: ['00:05'] });
  for (const row of [old('after lunch'), old('8AM & 5PM'), old('8AM', TWO)]) {
    const next = repeatPlan(row, '2027-01-10');
    assert.equal(next.some(d => 'visitTimes' in d || 'time' in d), false);
    assert.equal(timeNotCopied(row, next), row.timeText);
  }
  assert.deepEqual(timesToCopy(day('2026-12-01', ONE), { dateOnly: true, timeText: '9AM' }), {}, 'a hidden old time stays hidden');
  assert.equal(timeNotCopied({ daySchedule: [day('2026-12-01', ONE)] }, []), '');
});

test('changing the start and then the end keeps each day its own time', () => {
  const S = 'Basic Visit|300', at = (date, time) => ({ date, service: S, visitTimes: [time] });
  const typed = [at('2026-12-26', '09:00'), at('2026-12-27', '17:00')];
  const change = (days, from, to) => resizeVisitSchedule(days, from, to, dayTemplate(days), '', typed);
  const times = days => days.map(d => [d.date.slice(8), d.visitTimes?.[0]]);
  // Moved: the end follows the new start for a moment, so one day is left.
  const started = change(typed, '2026-12-29', '2026-12-29');
  assert.deepEqual(times(started), [['29', undefined]], 'not guessed');
  assert.deepEqual(times(change(started, '2026-12-29', '2026-12-30')), [['29', '09:00'], ['30', '17:00']]);
  // A wrong end, put right again: Dec 27 must not get the time of Dec 26.
  const short = change(typed, '2026-12-26', '2026-12-26');
  assert.deepEqual(times(change(short, '2026-12-26', '2026-12-28')), [['26', '09:00'], ['27', '17:00'], ['28', undefined]]);
  // Everything typed on that day comes back, so the price is right again.
  const extra = [typed[0], { ...typed[1], distance: 50 }];
  const cut = resizeVisitSchedule(extra, '2026-12-26', '2026-12-26', dayTemplate(extra), '', extra);
  assert.equal(calcDayTotal(resizeVisitSchedule(cut, '2026-12-26', '2026-12-27', dayTemplate(cut), '', extra)[1]), 350);
});

test('a wrong end date put right again brings back services, gaps and charges', () => {
  const day = (n, service, more) => ({ date: '2026-12-' + n, service, ...more });
  const typed = [day(24, 'Basic Visit|250'), day(25, 'Twice-a-day Visit|400', { visitTimes: ['09:00', '18:00'] }), day(27, 'Basic Visit|250', { distance: 50 })];
  const change = (days, from, to) => resizeVisitSchedule(days, from, to, dayTemplate(days), '', typed);
  const facts = days => days.map(d => [d.date, d.service.split('|')[0], d.visitTimes?.length || 0, d.distance]);
  const same = [['2026-12-24', 'Basic Visit', 0, 0], ['2026-12-25', 'Twice-a-day Visit', 2, 0], ['2026-12-27', 'Basic Visit', 0, 50]];
  assert.deepEqual(facts(change(change(typed, '2026-12-24', '2026-12-24'), '2026-12-24', '2026-12-27')), same);
  // The whole stay moved to other dates.
  const moved = change(change(typed, '2027-01-04', '2027-01-04'), '2027-01-04', '2027-01-07');
  assert.deepEqual(facts(moved), same.map(([date, ...rest]) => [date.replace('2026-12-2', '2027-01-0'), ...rest]));
  // Longer: the days already there stay, the new ones copy the usual service.
  assert.deepEqual(facts(change(typed, '2026-12-24', '2026-12-29')).slice(3), [['2026-12-28', 'Basic Visit', 0, 0], ['2026-12-29', 'Basic Visit', 0, 0]]);
  assert.equal(typed.length, 3);
});

test('an older typed time changed for the whole booking reaches its days', () => {
  const day = (date, time) => ({ date, service: 'Basic Visit|200', time });
  const shown = (days, timeText) => days.map(d => savedTimes(d, { timeText })[0]);
  const one = [day('2026-12-23', '9:00 AM')];
  assert.deepEqual(shown(followTime(one, '9:00 AM'), '2:00 PM'), ['2:00 PM']);
  assert.deepEqual(shown(followTime(one, '1:00 PM'), '2:00 PM'), ['2:00 PM'], 'also when an earlier change never reached the day');
  const mixed = [day('2026-12-23', '9AM'), day('2026-12-24', '9AM'), day('2026-12-25', '5PM')];
  assert.deepEqual(shown(followTime(followTime(mixed, '9AM'), '9AM'), '2PM'), ['2PM', '2PM', '5PM'], 'its own time stays');
  assert.equal(mixed[0].time, '9AM');
});

test('Schedule and View say the typed time that Today says', () => {
  const day = time => ({ date: '2026-12-23', service: 'Basic Visit|200', time });
  assert.equal(typedTime({ timeText: '9AM', daySchedule: [day('2PM')] }, 'several'), '2PM');
  assert.equal(typedTime({ timeText: '9AM', daySchedule: [day(''), day('5PM')] }, 'several'), 'several');
  assert.equal(typedTime({ timeText: '9AM' }, 'several'), '9AM');
  assert.equal(typedTime({ daySchedule: [day('')] }, 'several'), '');
  assert.equal(typedTime({ dateOnly: true, timeText: '9AM' }, 'several'), '');
});

test('Repeat and Copy name every typed time they leave behind', () => {
  const day = (date, time) => ({ date, service: 'Basic Visit|200', time });
  const mixed = { daySchedule: [day('2026-12-01', '9AM'), day('2026-12-02', 'after lunch')] };
  const days = repeatPlan(mixed, '2027-01-10');
  assert.deepEqual(days.map(d => d.visitTimes), [['09:00'], undefined]);
  assert.equal(timeNotCopied(mixed, days), 'after lunch');
  // Without AM or PM it can be morning or night.
  assert.deepEqual(timesToCopy(day('2026-12-01', '10:00'), {}), {});
  assert.deepEqual(timesToCopy(day('2026-12-01', '17:00'), {}), { visitTimes: ['17:00'] });
});
