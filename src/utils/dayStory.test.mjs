import test from 'node:test';
import assert from 'node:assert/strict';
import { dayStory, storyStats } from './dayStory.js';
import { visitKey } from './visitProgress.js';

const date = '2026-12-20';
const two = { id:'a', clientId:'1', date, status:'done', service:'Twice-a-day Visit|350',
  visitChecks:{ [visitKey(date,2)]:true }, timeText:'legacy', notes:'sensitive' };
const one = { id:'b', clientId:'1', startDate:'2026-12-19', endDate:date, service:'Basic Visit|200' };
const clients = [{id:'1', name:'Private owner', address:'Private street'}];

test('day story separates repeated visits and bookings from actual ticks and preserves legacy fields', () => {
  const input = [two, one, two];
  const before = structuredClone(input);
  const summary = dayStory(input, clients, date, date);
  assert.deepEqual(summary.rows[0].checks, [false,true]);
  assert.deepEqual(storyStats(summary,date,false),{ date, count:3, bookings:2, checkedOnly:false });
  assert.deepEqual(storyStats(summary,date,true),{ date, count:1, bookings:1, checkedOnly:true });
  assert.deepEqual(input,before);
});

test('gaps, duplicate days, legacy dates, extra visits and tentative or cancelled bookings', () => {
  const days = [{date:'2026-12-19'}, {date:'2026-12-21'}];
  const schedule = { ...one, daySchedule:days };
  const excluded = ['tentative','cancelled','canceled'].map(status => ({ ...one, id:status, status }));
  assert.equal(dayStory([schedule,...excluded],clients,date,date).rows.length,0);
  const repeated = { ...one, daySchedule:[{date, extraVisit:100},{date}] };
  assert.equal(dayStory([repeated],clients,date,date).visits,2);
  assert.equal(dayStory([{...one,startDate:'2026-1-2',endDate:null}],clients,'2026-01-02',date).visits,1);
  assert.equal(dayStory([two],clients,date,'2026-12-19').visits,0);
});

test('uncertain counts prevent an incomplete export and custom visit counts are honored', () => {
  const custom = {...two, service:'Custom',visitChecks:{}};
  assert.equal(storyStats(dayStory([one,custom],clients,date,date),date,false),null);
  custom.visitChecks[visitKey(date,'count')] = 3;
  const summary = dayStory([custom],clients,date,date);
  assert.equal(summary.visits,3);
  assert.equal(storyStats(summary,date,true),null);
  assert.equal(storyStats(dayStory([],clients,date,date),date,false),null);
});
