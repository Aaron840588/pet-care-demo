import { summarizePeriod } from './periodSummary.js';
import { reviewYear, reviewYears } from './yearReview.js';
import { monthlySchedule } from './monthlySchedule.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyVisits, visitKey } from './visitProgress.js';
import { visitBounds } from './dailyReview.js';
import { dayStory, storyStats } from './dayStory.js';
import { periodSummary } from './storyPeriod.js';
import { reportWeek } from './reportQueue.js';
import { workload } from './workload.js';
import { paymentGroups, statements } from './paymentInbox.js';
import { percentageTip } from './peso.js';

const date = '2026-12-31';
const legacy = date + 'T17:00:00Z';
const b = { id:'a', clientId:'c', service:'Twice a day', date:legacy, status:'active' };
for (const row of [b, {...b, daySchedule:[{date},{date:legacy}]}]) {
  test('One checklist per date for ' + (row.daySchedule ? 'repeated days' : 'ISO dates'), () => {
    const before = structuredClone(row);
    assert.equal(dailyVisits([row],[],date)[0].checks.length,2);
    assert.equal(visitBounds(row,date).last,date);
    assert.equal(workload([row],[date],date).get(date).confirmed,2);
    assert.equal(reportWeek([row],'2027-01-01').rows.length,1);
    assert.equal(dayStory([row],[],date,date).visits,2);
    assert.equal(monthlySchedule([row],[],2026,11)[0].lines[0].range,"31");
    assert.deepEqual(row,before);
  });
}
test('conflicting counts block export and capacity certainty', () => {
  const rows = [{...b,daySchedule:[{date},{date,extraVisit:100}]}];
  assert.equal(workload(rows,[date],date).get(date).unknown,1);
  assert.equal(storyStats(dayStory(rows,[],date,date),date,false),null);
});
test('week crossing year and month keep ticks separate, with private names excluded', () => {
  const rows = [{...b,startDate:date,endDate:'2027-01-02',visitChecks:{[visitKey(date,2)]:true}}];
  const clients = [{id:'c',name:'Private',pets:['Private']}];
  const week = periodSummary(rows,clients,date,date,'Week');
  assert.deepEqual([week.first,week.last,week.visits,week.checked,week.rows.length,week.pets],
    ['2026-12-28','2027-01-03',6,1,1,1]);
  assert.deepEqual(storyStats(week,week.first,true),{date:week.first,count:1,bookings:1,checkedOnly:true});
  assert.equal(periodSummary(rows,clients,date,date,'Month').visits,2);
  assert.equal(periodSummary([],[], '2028-02-14',date,'Month').last,'2028-02-29');
});
test('ambiguous clients and undated payments remain separate, statements include paid invoices', () => {
  const clients = [{id:'a',name:'Sam'},{id:'b',name:'sam'}];
  const invoice = {clientId:'a',toName:'Sam',total:255,paid:10,tip:25.5,dateSaved:legacy};
  const rows = [{...invoice,id:1},{...invoice,id:2,paid:255},{...invoice,id:3,dateSaved:''},
    {...invoice,id:4,clientId:null}];
  const before = structuredClone(rows);
  const groups = paymentGroups(clients,rows);
  assert.equal(groups.length,2);
  assert.equal(groups.find(g=>g.unmatched).rows[0].id,4);
  assert.equal(groups.find(g=>!g.unmatched).outstanding,490);
  assert.deepEqual(statements(rows.slice(0,3)).map(m=>[m.month,m.count,m.outstanding,m.tip]),
    [['2026-12',2,245,51],['Undated',1,245,25.5]]);
  assert.deepEqual(rows,before);
});
test('tip percentages keep centavos', () => {
  assert.equal(percentageTip(255,10),25.5);
  assert.equal(percentageTip(123.45,10),12.35);
});

test('earnings reports count legacy visit dates without filtering paid, older or undated records', () => {
  const bookings = [{...b, daySchedule:[{date:legacy},{date}]}, {...b,id:'range',date:'2020-01-01T00:00:00Z'}];
  const invoices = [{dateSaved:legacy,total:5,paid:5},{total:10},{dateSaved:'2020-1-1',total:20}];
  const report = summarizePeriod({ bookings,invoices },date,date);
  assert.deepEqual([report.visits,report.visitDays,report.total],[2,1,5]);
  assert.equal(reviewYear({ bookings,invoices },2026).visitDays,1);
  assert.equal(reviewYears({ bookings }).includes(2020),true);
  assert.equal(reviewYear({ bookings,invoices },2020).visitDays,1);
  assert.equal(statements(invoices).reduce((sum,m) => sum + m.total,0),35);
});
