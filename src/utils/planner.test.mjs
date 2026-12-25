import test from 'node:test';
import assert from 'node:assert/strict';
import { prepRevision, slotLabels, planWeek, capacity, cellLabel, reply, careFlags } from './planner.js';
import { visitKey } from './visitDays.js';

const today = '2026-12-30';
const b = { id:'b', clientId:'a', status:'active', startDate:today, service:'Twice daily', total:301 };
const clients = [{ id:'a', name:'Private', pets:[{name:'Milo', allergies:'Food', medications:[{name:'test'}]}] }];
const plan = rows => planWeek(rows,clients,today,0);

test('grid aggregates a client by ID without merging names or mixing checked and tentative slots',()=>{
  const checked = { ...b, visitChecks:{[visitKey(today,1)]:true,[visitKey(today,2)]:true} };
  const hold = { ...b, id:'h', status:'tentative', service:'Basic Visit' };
  const data = [checked,hold,{ ...hold,id:'other',clientId:'c',clientName:'Private' }];
  const before = structuredClone(data);
  assert.equal(cellLabel(plan([checked]).people[0].cells.get(today)),'2✓');
  const {people,days} = plan(data);
  assert.equal(people.length,2);
  assert.equal(cellLabel(people.find(p=>p.id==='client/a').cells.get(today)),'3*');
  assert.equal(days[0].holds,2);
  assert.equal(days[0].visits,4);
  assert.equal(days[0].estimate,30100);
  assert.deepEqual(data,before);
});

test('availability includes holds, stays private and never suggests capacity for unknown or offline days',()=>{
  const [day,free] = plan([b,{...b,id:'hold',status:'tentative'}]).days;
  assert.deepEqual(capacity(day,4,true),['full','Full']);
  assert.deepEqual(capacity(day,3,true),['over','1 over']);
  assert.deepEqual(capacity(free,3,true),['open','Rest day']);
  assert.match(reply(day,6,true),/2 visits/);
  assert.doesNotMatch(reply(day,6,true),/Milo|Private|301/);
  assert.equal(reply(day,6,false),'');
  const unknown = plan([{...b,service:'custom',visitTimes:['09:00']}]).days[0];
  assert.equal(unknown.visits,0);
  assert.equal(reply(unknown,6,true),'');
  assert.equal(capacity(unknown,6,true)[1],'Check');
});

test('cancelled dates are visible but never count as visits, holds or income',()=>{
  for(const status of ['cancelled','canceled']){
    const {days,people} = plan([{...b,status}]);
    assert.equal(days[0].cancelled.length,1);
    assert.equal(days[0].visits,0);
    assert.equal(days[0].estimate,0);
    assert.equal(people.length,0);
  }
});

test('daily estimates split cents over unique actual dates including year boundaries',()=>{
  const daySchedule = [today,today,'2027-01-01','2027-01-02'].map(date=>({date,service:'Basic Visit'}));
  const {days} = plan([{...b,daySchedule,total:100}]);
  assert.deepEqual(days.slice(0,4).map(d=>d.estimate),[3334,0,3333,3333]);
  assert.equal(days[3].rows[0].day,3);
  assert.equal(plan([{...b,total:''}]).days[0].unpriced,1);
  assert.equal(plan([{...b,startDate:'2025-01-01',endDate:today}]).days[0].rows[0].day,729);
});

test('care flags and second visit time remain on the intended date',()=>{
  const [day] = plan([{...b,visitTimes:['','17:45'],specialNeeds:50}]).days;
  assert.deepEqual(day.rows[0].times,['','5:45 PM']);
  assert.deepEqual(careFlags(day.rows[0],today),['Medication','Allergies','Special care']);
  assert.equal(day.visits,2);
  assert.equal(day.rows[0].booking.visitChecks,undefined);
});

test('preparation tracks instructions and schedule independently of visit completion',()=>{
  const row = plan([b]).days[0].rows[0];
  const revision = prepRevision(row,today);
  for (const change of [{ times:['','8:00 PM'] }, { visits:1 },
    {client:{...row.client,quickNotes:{care:'different'}}},
    {client:{...row.client,pets:[{medications:[{name:'changed'}]}]}},
    {booking:{...b,notes:'updated'}}]) {
    assert.notEqual(prepRevision({...row,...change},today),revision);
  }
  assert.equal(prepRevision({...row,booking:{...b,visitChecks:{a:true}}},today),revision);
});

test('time details preserve empty slots on either side and avoid guessing legacy assignments',()=>{
  assert.equal(slotLabels({visits:2,separateTimes:true,times:['','5:00 PM']}),'1. Date only / 2. 5:00 PM');
  assert.equal(slotLabels({visits:2,separateTimes:true,times:['8:00 AM']}),'1. 8:00 AM / 2. Date only');
  assert.equal(slotLabels({visits:2,times:['Morning']}),'Morning');
  assert.equal(slotLabels({visits:1}),'Date only');
});

test('conflicting counts never become known capacity or checked visits',()=>{
  const daySchedule = ['Twice daily','Basic Visit'].map(service=>({date:today,service}));
  const {days, people} = plan([{...b,daySchedule}]);
  assert.equal(days[0].visits,0);
  assert.equal(cellLabel(people[0].cells.get(today)),'?');
  assert.equal(reply(days[0],6,true),'');
  assert.equal(days[0].unknown,1);
});

test('namesake labels distinguish grid rows and match their cards',()=>{
  const {people} = plan([b,{...b,id:'second',clientId:'other',clientName:'Private'}]);
  assert.notEqual(people[0].name,people[1].name);
  for (const person of people) assert.equal(person.name,person.cells.get(today).rows[0].name);
});
