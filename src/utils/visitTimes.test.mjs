import test from 'node:test';
import assert from 'node:assert/strict';
import { displayTimes, timeLine, setClock, savedTimes, timedVisits } from './visitTimes.js';
import { dailyVisits, visitKey } from './visitProgress.js';
import { glanceWeek } from './glance.js';
import { repeatPlan, weekAhead } from './visitPlanning.js';
import { calcDayTotal } from './calculations.js';
import { dayStory, storyStats } from './dayStory.js';
import { resizeVisitSchedule } from './scheduleLogic.js';

const date = '2026-12-20';
const day = {date, service:'Twice-a-day Visit|350'};
const timed = setClock(setClock(day,0,'08:15'),1,'18:45');
const booking = { id:'one',clientName:'Alex',dateOnly:true,daySchedule:[timed],visitChecks:{[visitKey(date,2)]:true} };

test('times are opt-in, keep blank visit positions and clear back to a date-only record', () => {
  assert.deepEqual(savedTimes(day),[]);
  assert.equal(setClock(day,0,'24:00'),day);
  assert.equal(setClock(day,1,''),day);
  const partial = setClock(timed,0,'');
  assert.deepEqual(savedTimes(partial),['','6:45 PM']);
  assert.deepEqual(setClock(partial,1,''),day);
  assert.deepEqual(savedTimes(timed),['8:15 AM','6:45 PM']);
  assert.deepEqual(savedTimes({time:'9AM & 7PM'}),['9AM & 7PM']);
  assert.deepEqual(savedTimes({}, {dateOnly:true,timeText:'hidden'}),[]);
  assert.equal(calcDayTotal(timed),calcDayTotal(day));
});
test('different clients interleave by time on both bars, without reordering the checklist or exposing times on Story', () => {
  const rows = [booking,{id:'two',clientName:'Sam',daySchedule:[{...day,service:'Basic Visit',visitTimes:['12:00']}]},
    {id:'other',daySchedule:[day]},{...booking,id:'cancel',status:'cancelled'}];
  const before = structuredClone(rows);
  const week = weekAhead(rows,date);
  const glance = glanceWeek(rows,[],date);
  for (const entries of [week[0].entries,glance.days[0].areas.flatMap(a => a.rows)]) {
    assert.deepEqual(timedVisits(entries).map(r=>[r.label,r.name]),[['8:15 AM','Alex'],['12:00 PM','Sam'],['6:45 PM','Alex']]);
  }
  assert.equal(week[0].confirmed,5);
  assert.equal(week[1].entries.length,0);
  assert.deepEqual(dailyVisits(rows,[],date)[0].checks.map(c=>c.checked),[false,true]);
  assert.deepEqual(storyStats(dayStory(rows,[],date,date),date,false),{date,count:5,bookings:3,checkedOnly:false});
  assert.deepEqual(rows,before);
});
test('repeats keep the times, a day added without a pattern starts blank, existing days retain times', () => {
  const expanded = resizeVisitSchedule([timed],date,'2026-12-21');
  assert.deepEqual(expanded[0].visitTimes,timed.visitTimes);
  assert.equal(expanded[1].visitTimes,undefined);
  const repeated = repeatPlan({...booking,daySchedule:[{...timed,date:date+'T00:00:00Z'}]},'2027-01-01');
  assert.equal(repeated.length,1);
  assert.deepEqual(repeated[0].visitTimes,timed.visitTimes);
  assert.equal('visitChecks' in repeated[0],false);
});

test('Schedule labels a trailing date-only visit without assigning legacy times to slots',()=>{
  const partial = setClock(timed,1,'');
  const labels = savedTimes(partial,booking);
  assert.equal(timeLine(displayTimes(labels,partial,booking)),'Visit 1 · 8:15 AM    Visit 2 · Date only');
  assert.deepEqual(labels,['8:15 AM']);
  const legacy={...day,time:'Morning & evening',visitTimes:[]};
  assert.deepEqual(displayTimes(savedTimes(legacy),legacy),['Morning & evening']);
  assert.deepEqual(displayTimes([],day),[]);
});
