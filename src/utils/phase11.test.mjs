import test from 'node:test';
import assert from 'node:assert/strict';
import { dayQueue, donationIndex, duplicateDonation, applyScan, visitTemplates } from './dailyCare.js';
import { dailyVisits } from './visitProgress.js';
import { summarizeInvoices } from './earnings.js';

const today='2026-12-20';
const booking={id:'b',clientName:'B',daySchedule:[{date:today,service:'Twice a day',visitTimes:['18:00','07:15'],visitEnds:['19:00','08:30']}],
  visitChecks:{d20261220_v2:true}};
test('chronological view keeps multi-visit keys and separates untimed work',()=>{
  const others=[{id:'a',clientName:'A',date:today,service:'Basic Visit'},
    {id:'c',clientName:'C',date:today,timeText:'10 AM',service:'Basic Visit'}];
  const rows=dailyVisits([booking,...others],[],today);
  const original=structuredClone(rows);
  const ordered=dayQueue(rows);
  assert.deepEqual(ordered.map(e=>[e.row.name,e.index]),[['B',2],['C',1],['B',1],['A',1]]);
  assert.equal(ordered[0].check.checked,true);
  assert.equal(ordered[2].check.key,'d20261220_v1');
  assert.deepEqual(rows,original);
});
test('date-only custom work stays unresolved and is not checked automatically',()=>{
  const rows=dailyVisits([{id:'c',date:today,service:'Custom'}],[],today);
  assert.equal(dayQueue(rows)[0].check,null);
  assert.equal(dayQueue(rows)[0].label,'');
});
test('message choices use only client and pet names and true completion state',()=>{
  const pets=[{name:'Clover',notes:'private',medications:[{name:'private'}]},'Mango'];
  const options=visitTemplates('Pat',pets,[{checked:false},{checked:true}]);
  assert.ok(!JSON.stringify(options).includes('private'));
  assert.ok(!options[1].text.includes('complete'));
  assert.match(options[2].text,/Visit 2.*Clover, Mango.*complete/);
  assert.equal(options.length,3);
  assert.equal(visitTemplates('Pat',pets,[{checked:true}]).at(-1).label,'Finished');
  assert.deepEqual(visitTemplates('Pat',pets,[]).map(v=>v.label),['Arrival']);
});
test('same receipt and same source draft are detected, blank references are allowed',()=>{
  const records=[{referenceNumber:'001 234-567',sourceDraftId:'saved'},{referenceNumber:''}];
  assert.equal(duplicateDonation(donationIndex(records),{referenceNumber:'001234567'},'other'),true);
  assert.equal(duplicateDonation(donationIndex(records),{referenceNumber:''},'saved'),true);
  assert.equal(duplicateDonation(donationIndex(records),{referenceNumber:''},'other'),false);
  assert.equal(duplicateDonation(donationIndex(records),{referenceNumber:'1234567'},'other'),false);
});
test('a delayed or repeated scan preserves typed amounts, corrections and intentionally cleared text',()=>{
  const before={donorName:'Lee',amount:'',rawDate:'',referenceNumber:'',rawText:'',screenshotName:''};
  const current={...before,amount:'24.50',donorName:'',referenceNumber:'010101'};
  const after=applyScan(current,before,{amount:99,donorName:'Alex',referenceNumber:'110',rawDate:'Dec 20'},'raw','demo');
  assert.deepEqual(after,{...current,rawDate:'Dec 20',rawText:'raw',screenshotName:'demo'});
  assert.deepEqual(applyScan(after,after,{amount:5},'other','other'),after);
});
test('earnings include older undated and recent invoices above 1000 records',()=>{
  const records=Array.from({length:1201},(_,i)=>({id:String(i),total:100,paid:50,tip:1,...(i?{dateSaved:i%2?'2008-02-01':today}:{})}));
  assert.equal(summarizeInvoices(records).total,120100);
  assert.equal(summarizeInvoices(records).paid,60050);
  assert.equal(summarizeInvoices(records).tip,1201);
});
