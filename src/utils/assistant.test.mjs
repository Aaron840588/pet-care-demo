import test from 'node:test';
import assert from 'node:assert/strict';
import { filterVisits, extraUpdates, firstClients, prepAlerts, oldPrep, visitMessageCurrent } from './assistant.js';
import { cellLabel, planWeek, reply } from './planner.js';
import { workload } from './workload.js';
import { dailyVisits } from './visitProgress.js';
import { messageKey } from './daySafety.js';

const date='2026-12-22';
const b={id:'one',clientId:'a',date,service:'Twice daily',status:'active'};
test('partial stays remaining, no automatic completion, uncertain stays visible',()=>{
  const rows = dailyVisits([b],[],date);
  rows[0].checks[0].checked=true;
  assert.equal(filterVisits(rows,'Remaining').length,1);
  assert.equal(filterVisits(rows,'Completed').length,0);
  rows[0].checks[1].checked=true;
  assert.equal(filterVisits(rows,'Completed').length,1);
  rows[0].uncertain=true;
  assert.deepEqual(filterVisits(rows,'Remaining'),rows);
});
test('partial progress never marks uncertain counts or holds complete',()=>{
  const cell={count:2,checked:1};
  assert.equal(cellLabel(cell),'1/2');
  assert.equal(cellLabel({...cell,held:true}),'2*');
  assert.equal(cellLabel({...cell,unknown:true}),'2?');
});
test('conflicting slots are uncounted across calendar, Today and Week in both orders',()=>{
  const days=['Twice daily','Basic visit'].map(service=>({service,date,visitTimes:['11:00']}));
  for(const daySchedule of [days,days.slice().reverse()]){
    const rows=[{...b,daySchedule}];
    const before=structuredClone(rows);
    const load=workload(rows,[date],date).get(date);
    assert.equal(load.confirmed,0);
    assert.equal(load.unknown,1);
    assert.equal(load.entries[0].times,undefined);
    const today=dailyVisits(rows,[],date)[0];
    assert.ok(today.uncertain && !today.checks.length);
    const week=planWeek(rows,[],date,0).days[0];
    assert.equal(week.visits,0);
    assert.equal(reply(week,6,true),'');
    assert.deepEqual(rows,before);
  }
});
test('requested dates still respect non-contiguous explicit schedules across years',()=>{
  const rows=[{...b,daySchedule:[{date},{date:'2027-01-01'}]}];
  assert.equal(workload(rows,['2026-12-25','2027-01-01'],date).get('2027-01-01').confirmed,2);
  assert.equal(workload(rows,['2026-12-25'],date).get('2026-12-25').confirmed,0);
});
test('prep flags use confirmed dates and recognize prior linked clients',()=>{
  const old={...b,id:'old',date:'2020-01-01',status:'done'};
  assert.equal(firstClients([b,old],date).size,0);
  const first=firstClients([b,{...old,status:'cancelled'}],date);
  const row={client:{id:'a',keyStatus:'pending'},day:1,of:2};
  assert.deepEqual(prepAlerts(row,first),['Check address','Check contact','Collect key','First scheduled visit']);
  assert.ok(!prepAlerts({...row,tentative:true},first).includes('First scheduled visit'));
});
test('only own old prep fingerprints are eligible for manual cleanup',()=>{
  const key=(d,owner='a',type='pc-prep')=>JSON.stringify([type,owner,d,'b','c']);
  const old='2025-01-01';
  const keys=[key(old),key(old,'other'),key(date),key('2026-12-23'),key(old,'a','pc-report'),key('invalid'),key('2025-02-03'),'draft'];
  const storage={length:keys.length,key:i=>keys[i],getItem:k=>k===keys[6]?'unfinished':'a'.repeat(64)};
  assert.deepEqual(oldPrep(storage,'a',date).map(x=>x.key),[keys[0]]);
});
test('care messages exclude private details and confirmation uses its own draft key',()=>{
  const variants=extraUpdates('Pat',[{name:'Milo',medications:[{name:'private'}],notes:'secret'}]);
  assert.match(variants[1].text,/Milo/);
  assert.doesNotMatch(JSON.stringify(variants),/secret|private/);
  const draft={booking:b,date};
  assert.notEqual(messageKey('a',draft),messageKey('a',{...draft,index:'tomorrow'}));
});

test('stale templates cannot be shared across midnight, cancellations, edits or client switches',()=>{
  const client={id:'a',name:'Pat',pets:['Milo']};
  const draft={date,booking:b,client};
  assert.equal(visitMessageCurrent(draft,date,b,client),true);
  assert.equal(visitMessageCurrent(draft,'2026-12-23',b,client),false);
  for (const change of [{status:'cancelled'},{date:'2026-12-23'},{clientId:'other'},
    {visitChecks:{one:true}},{service:'1x'}]) {
    assert.equal(visitMessageCurrent(draft,date,{...b,...change},client),false);
  }
  assert.equal(visitMessageCurrent(draft,date,b,{...client,pets:['Other']}),false);
  assert.equal(visitMessageCurrent(draft,date,undefined,client),false);
  const confirm={...draft,index:'tomorrow'};
  assert.equal(visitMessageCurrent(confirm,'2026-12-21',b,client),true);
  assert.equal(visitMessageCurrent(confirm,date,b,client),false);
});

test('manual cleanup ignores malformed owner records and invalid cutoff dates',()=>{
  const key=JSON.stringify(['pc-prep','a','2025-01-01','b',{unrecognized:true}]);
  const storage={length:1,key:()=>key,getItem:()=> 'a'.repeat(64)};
  assert.deepEqual(oldPrep(storage,'a',date),[]);
  assert.deepEqual(oldPrep(storage,'a','2026-1-1'),[]);
});
