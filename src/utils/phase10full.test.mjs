import { reviewSchedule, workload } from './workload.js';
import { dailyVisits } from './visitProgress.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setClock, setEnd } from './visitTimes.js';
import { overlapWarnings } from './overlaps.js';
import { reportSlots, reportState } from './reportQueue.js';
import { rememberReport, yesterdayReport } from './reportCopy.js';
import { petReminders, petEditConflict } from './petReminders.js';
import { periodSummary } from './storyPeriod.js';
import { pageCount, statementPage } from './statementPages.js';
import { statements } from './paymentInbox.js';
import { requiredFeeds } from './liveReads.js';

const date='2026-12-31';
const day={date,visitTimes:['08:00'],visitEnds:['09:00']};
const booking={id:'b',clientId:'c',service:'Twice a day',daySchedule:[day],visitChecks:{d20261231_v2:true}};
const storage=()=>{
  const map=new Map();
  return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
};

test('overlap checks preserve date-only visits and allow adjacent visits',()=>{
  const warns=(time,end,extra={})=>overlapWarnings([{...booking,...extra}],[{date,visitTimes:[time],visitEnds:[end]}]).size;
  assert.equal(warns('',''),0);
  assert.equal(warns('08:00'),1);
  assert.equal(warns('08:30'),1);
  assert.equal(warns('07:00','08:00'),0);
  assert.equal(warns('09:00','09:45'),0);
  assert.equal(warns('07:45','09:15'),1);
  assert.equal(warns('08:30','',{status:'cancelled'}),0);
  assert.equal(overlapWarnings([booking],[day],'b').size,0);
  assert.equal(overlapWarnings([],[{date,visitTimes:['08:00','08:00']}]).size,1);
  assert.equal(overlapWarnings([{...booking,daySchedule:[{date,visitTimes:['23:45'],visitEnds:['00:30']}]}],
    [{date:'2027-01-01',visitTimes:['00:15']}]).size,1);
  assert.deepEqual(setClock(day,0,''),{date});
  assert.deepEqual(setEnd({date},0,'09:00'),{date});
  assert.deepEqual(day.visitEnds,['09:00']);
});

test('reports preserve day checks without inferring multiple deliveries or completion',()=>{
  const store=storage();
  const [a,b]=reportSlots('owner',booking,date);
  assert.equal(a.done,false);
  assert.equal(b.done,true);
  store.setItem(a.legacy,'1');
  store.setItem(b.key,'1');
  assert.equal(reportState(a,store),'day-marked');
  assert.equal(reportState(b,store),'sent');
  assert.equal(reportState(reportSlots('other',booking,date)[1],store),'unchecked');
  assert.equal(store.getItem(a.legacy),'1');
});

test('previous report copies only matched text, retaining the original',()=>{
  const store=storage();
  const form={clientId:'c',petNames:'Pet',visitIndex:2,visitDate:date,message:'Text',checkedTasks:{fed:true},photos:['photo'],reviewedCopy:true};
  rememberReport(store,'owner',form);
  const next={...form,visitDate:'2027-01-01'};
  const copy=yesterdayReport(store,'owner',next);
  assert.equal(copy.message,'Text');
  assert.equal(copy.photos,undefined);
  assert.equal(copy.reviewedCopy,undefined);
  assert.deepEqual(copy.checkedTasks,{});
  for (const change of [{clientId:'b'},{petNames:'Other'},{visitIndex:1},{visitDate:'2027-01-02'}])
    assert.equal(yesterdayReport(store,'owner',{...next,...change}),null);
  assert.equal(yesterdayReport(store,'other',next),null);
  assert.equal(form.checkedTasks.fed,true);
});

test('statement images include every row and omit private notes',()=>{
  const rows=Array.from({length:601},(_,i)=>({id:String(i),dateSaved:date,total:10,paid:2,tip:1,notes:'private'}));
  const [bill]=statements(rows);
  const pages=Array.from({length:pageCount(bill)},(_,i)=>statementPage(bill,i));
  assert.equal(pages.length,61);
  assert.doesNotMatch(pages[0][1][0], /^\d{4}-/);
  assert.equal(pages.reduce((n,page)=>n+page.length-2,0),601);
  assert.deepEqual(pages.at(-1).at(-1),pages[0].at(-1));
  assert.ok(!JSON.stringify(pages).includes('private'));
});

test('pet reminders include overdue and boundary dates and do not request donations',()=>{
  assert.deepEqual(requiredFeeds('pet-care'),['ownPets']);
  const rows=petReminders([{id:'a',isSick:true,nextMedicationDate:'2027-01-07',nextVaccineDate:'2027-01-30'},
    {id:'b',nextMedicationDate:'2027-01-08',nextVaccineDate:'2027-01-31'},
    {id:'c',nextVaccineDate:'2026-02-31',nextMedicationDate:'2026-01-01'},{}],date);
  assert.deepEqual(rows.map(r=>r.id),['c','a','a']);
});

test('monthly achievements count checked visits and unique linked profiles only',()=>{
  const summary=periodSummary([booking,{...booking,id:'second'},{...booking,id:'other',clientId:'p',visitChecks:{}}],
    [{id:'c',name:'Private',pets:['A','B']},{id:'p',pets:['C']}],date,date,'Month');
  assert.deepEqual(summary.achievement,{clients:1,pets:2});
  assert.equal(summary.checked,2);
});

test('reducing the visit count keeps stored times without phantom visits or overlap alerts',()=>{
  for(const service of ['Basic Visit','Custom']) {
    const reduced={...day,service,visitTimes:['08:00','17:00'],visitEnds:['09:00','18:00']};
    const b={...booking,daySchedule:[reduced],visitChecks:{d20261231_vcount:1}};
    const original=structuredClone(b);
    const other={date,visitTimes:['17:30']};
    assert.equal(overlapWarnings([b],[other]).size,0);
    assert.equal(overlapWarnings([b,{id:'other',daySchedule:[other]}],[reduced],b.id).size,0);
    assert.equal(workload([b],[date],date).get(date).entries[0].times.length,1);
    assert.equal(dailyVisits([b],[],date)[0].times.length,1);
    assert.deepEqual(reviewSchedule([b],[reduced],date,b.id,'c',8,true)[0].reasons,[]);
    assert.deepEqual(b,original);
    const restored={...b,daySchedule:[{...reduced,service:'Twice a day'}]};
    assert.equal(overlapWarnings([restored],[other]).size,1);
  }
});

test('a whole-day report never marks the first of multiple visits as sent',()=>{
  const store=storage();
  const custom={...booking,service:'Custom',visitChecks:{d20261231_v1:true}};
  const [whole]=reportSlots('owner',custom,date);
  assert.equal(whole.index,0);
  assert.equal(whole.done,false);
  store.setItem(whole.key,'1');
  const confirmed=reportSlots('owner',booking,date);
  assert.deepEqual(confirmed.map(slot=>reportState(slot,store)),['day-marked','day-marked']);
  const form={clientId:'c',petNames:'Pet',visitDate:date,visitIndex:0,message:'whole day'};
  rememberReport(store,'owner',form);
  assert.equal(yesterdayReport(store,'owner',{...form,visitIndex:1,visitDate:'2027-01-01'}),null);
  assert.equal(yesterdayReport(store,'owner',{...form,visitDate:'2027-01-01'}).visitIndex,0);
});

test('an edit preserves unrelated pet changes and detects stale medication details',()=>{
  const base={name:'Pet',medicationName:'A',nextMedicationDate:date};
  const edit={nextMedicationDate:'2027-01-03'};
  assert.equal(petEditConflict(base,edit,{...base,name:'New name'}),false);
  assert.equal(petEditConflict(base,edit,{...base,...edit}),false);
  assert.equal(petEditConflict(base,edit,{...base,medicationName:'B'}),true);
  assert.equal(petEditConflict(base,edit,{...base,nextMedicationDate:'2027-01-01'}),true);
});
