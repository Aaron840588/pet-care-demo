import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedSlot, exportCurrent, reportProgress, nearbyDates, visitEdge, businessWeek, differentBookingTotal, shouldCelebrateAllVisits } from './phase16.js';

test('invoice comparison preserves zero, rounds centavos and skips unknown totals', () => {
  assert.equal(differentBookingTotal({total:0},1750),0);
  assert.equal(differentBookingTotal({finalTotal:'50.35'},50.34),50.35);
  assert.equal(differentBookingTotal({total:50.35},50.350001),null);
  for (const total of [undefined,null,'','bad']) assert.equal(differentBookingTotal({total},100),null);
});

const date='2026-12-22', tomorrow='2026-12-23';
const day={date,service:'Basic Visit|100'};
const booking={id:'b',clientId:'c',status:'active',daySchedule:[day,{...day,date:tomorrow}],total:200};
const form={clientId:'c',visitBookingId:'b',visitDate:date,originDate:date,visitIndex:1};

test('Report delivery stays on the original day, client and visit',()=>{
  const link=(changes={},b=booking)=>linkedSlot('owner',{...form,...changes},[b]);
  assert.equal(link().index,1);
  for(const edit of [{visitDate:'2032-05-01'},{visitDate:tomorrow},{clientId:'other'},{visitIndex:2},{visitBookingId:'missing'}]) assert.equal(link(edit),null);
  for(const status of ['tentative','cancelled','canceled']) assert.equal(link({},{...booking,status}),null);
  assert.equal(link({},{...booking,daySchedule:[{...day,date:tomorrow}]}),null);
  assert.equal(link({},{...booking,status:'done'}).index,1);
});

test('New photos, notes or another visit invalidate a previous export',()=>{
  const photos=[], snapshot={key:'a',form,photos};
  assert.ok(exportCurrent(snapshot,'a',form,photos));
  assert.ok(!exportCurrent(snapshot,'b',form,photos));
  assert.ok(!exportCurrent(snapshot,'a',{...form,notes:'new'},photos));
  assert.ok(!exportCurrent(snapshot,'a',form,['new']));
});

test('Exporting never implies delivery. Only existing local drafts offer resume',()=>{
  const slot=linkedSlot('owner',form,[booking]);
  const db=new Map(), storage={getItem:key=>db.get(key)??null};
  const hint='pc-report-progress:'+slot.key;
  db.set(hint,JSON.stringify({id:'copy',stage:'draft'}));
  assert.equal(reportProgress(slot,new Set(),storage).draftId,undefined);
  assert.equal(reportProgress(slot,new Set(['copy']),storage).label,'Draft');
  db.set(hint,JSON.stringify({id:'copy',stage:'exported'}));
  assert.equal(reportProgress(slot,new Set(),storage).sent,undefined);
  db.set(slot.key,'1');
  assert.equal(reportProgress(slot,new Set(),storage).sent,true);
});

test('Nearby date suggestions exclude tentative holds, other requested days, unavailable sync and unknown counts',()=>{
  const hold={...booking,status:'tentative'};
  const days=[day,{...day,date:'2026-12-24'}];
  const choices=nearbyDates([hold],day,days,date,null,'other',1,true);
  assert.deepEqual(choices,['2026-12-25','2026-12-26','2026-12-27']);
  assert.deepEqual(nearbyDates([],day,days,date,null,'c',6,false),[]);
  assert.deepEqual(nearbyDates([],{date,service:'custom'},days,date,null,'c',6,true),[]);
});

test('Optional clocks only constrain an actual overlap, including after midnight',()=>{
  const late={...booking,daySchedule:[{...day,visitTimes:['23:00'],visitEnds:['01:00']}]};
  const choice=d=>nearbyDates([late],d,[d],date,null,'other',6,true)[0];
  assert.equal(choice(day),tomorrow);
  assert.equal(choice({...day,visitTimes:['00:30']}),'2026-12-24');
  assert.equal(choice({...day,visitTimes:['01:00']}),tomorrow);
});

test('Visit labels follow actual dates, not gaps in a booking',()=>{
  assert.equal(visitEdge(booking,date),'First day');
  assert.equal(visitEdge(booking,tomorrow),'Last day');
  assert.equal(visitEdge({...booking,daySchedule:[day]},date),'One day');
});

test('Weekly overview keeps all invoices, separates estimates and skips linked, tentative and cancelled stays',()=>{
  const invoices=Array.from({length:601},(_,i)=>({id:String(i),dateSaved:date,paid:1,total:3,tip:0.25}));
  const closed={...booking,status:'done',id:'old'};
  const rows=[booking,closed,{...closed,id:'linked'},{...booking,id:'held',status:'tentative'},{...booking,id:'x',status:'cancelled'}];
  const data=businessWeek(rows,[],[...invoices,{bookingId:'linked',dateSaved:'2020-01-01',paid:100}],date);
  assert.equal(data.past.collected,751.25);
  assert.equal(data.past.outstanding,1202);
  assert.equal(data.estimate,200);
  assert.deepEqual(data.unlinked,[closed]);
  assert.deepEqual(data.returning.map(r=>r.b.id),['b']);
});

test('Review fixes: status normalization, invalid nearbyDates, Back stacking, saved-draft message and report handoff', async () => {
  const { readFileSync } = await import('node:fs');
  for (const status of ['Tentative', ' Cancelled ', 'CANCELED']) {
    assert.equal(linkedSlot('owner', form, [{ ...booking, status }]), null);
  }
  assert.equal(linkedSlot('owner', form, [{ ...booking, status: ' Done ' }]).index, 1);

  const upperDone = { ...booking, id: 'u1', status: ' Done ' };
  const upperCancel = { ...booking, id: 'u2', status: ' Cancelled ' };
  const upperTent = { ...booking, id: 'u3', status: ' Tentative ' };
  const week = businessWeek([booking, upperDone, upperCancel, upperTent], [], [], date);
  assert.deepEqual(week.unlinked.map(r => r.id), ['u1']);
  assert.deepEqual(week.returning.map(r => r.b.id), ['b']);

  for (const badDate of ['', 'invalid', '2026-02-31', null]) {
    assert.deepEqual(nearbyDates([], { ...day, date: badDate }, [], date, null, 'c', 6, true), []);
  }

  const scheduleSrc = readFileSync(new URL('../views/ScheduleView.jsx', import.meta.url), 'utf8');
  assert.match(scheduleSrc, /const \[request,\s*setRequest\] = useState\(null\);/);
  assert.match(scheduleSrc, /if \(target\?\.request\) setRequest\(\{\}\);/);

  const requestSrc = readFileSync(new URL('../features/schedule/QuickRequest.jsx', import.meta.url), 'utf8');
  assert.match(requestSrc, /if \(\/Draft already saved\/i\.test\(error\?\.message \|\| ''\)\)/);

  const dashSrc = readFileSync(new URL('../views/DashboardView.jsx', import.meta.url), 'utf8');
  assert.match(dashSrc, /setActiveTab\('report-card',\s*\{\s*visit:\s*\{\s*id:\s*booking\.id,\s*date:\s*todayStr,\s*index\s*\},\s*\.\.\.\(draftId \? \{ draftId \} : \{\}\)\s*\}\)/);

  const reviewSrc = readFileSync(new URL('../components/ReportReview.jsx', import.meta.url), 'utf8');
  assert.match(reviewSrc, /go\('report-card',\s*\{\s*visit:\s*\{\s*id:\s*booking\.id,\s*date,\s*index\s*\},\s*\.\.\.\(draftId \? \{ draftId \} : \{\}\)\s*\}\)/);
});

test('shouldCelebrateAllVisits triggers only when checking off the final synced visit', () => {
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 1, completed: 0, checking: true }), true);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 5, completed: 4, checking: true }), true);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 5, completed: 4, checking: false }), false);
  assert.equal(shouldCelebrateAllVisits({ synced: false, uncertainCount: 0, total: 5, completed: 4, checking: true }), false);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 1, total: 5, completed: 4, checking: true }), false);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 5, completed: 3, checking: true }), false);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 5, completed: 5, checking: true }), false);
  assert.equal(shouldCelebrateAllVisits({ synced: true, uncertainCount: 0, total: 0, completed: 0, checking: true }), false);
});

test('Audit fixes: businessWeek estimate, non-finite invoiceTotal, required originDate, and nearbyDates guards', () => {
  // #33 #1: capitalized/padded cancelled and tentative bookings must not inflate estimate
  const week = businessWeek([
    { id: 'c1', status: ' Cancelled ', startDate: date, endDate: date, total: 500 },
    { id: 't1', status: ' Tentative ', startDate: date, endDate: date, total: 300 },
    { id: 'd1', status: ' Done ', startDate: date, endDate: date, total: 200 },
  ], [], [], date);
  assert.equal(week.estimate, 0);
  assert.equal(week.unpriced, false);
  assert.deepEqual(week.unlinked.map(b => b.id), ['d1']);

  // #33 #2: non-finite invoiceTotal returns null
  assert.equal(differentBookingTotal({ total: 100 }, NaN), null);
  assert.equal(differentBookingTotal({ total: 100 }, Infinity), null);

  // #34 #4: blank, missing, or invalid originDate cannot link another day
  for (const originDate of ['', undefined, null, '2026-02-31']) {
    assert.equal(linkedSlot('owner', { ...form, visitDate: tomorrow, originDate }, [booking]), null);
    assert.equal(linkedSlot('owner', { ...form, originDate }, [booking]), null);
  }

  // #34 #1: adjacent overnight candidates must not self-clash
  const overnightDay = {
    date,
    service: '2x Visit|200',
    visitTimes: ['01:00', '23:00'],
    visitEnds: ['01:30', '02:00'],
  };
  assert.deepEqual(
    nearbyDates([], overnightDay, [overnightDay], date, null, 'c1', 6, true),
    ['2026-12-23', '2026-12-24', '2026-12-25']
  );

  // #34 #2: editingId preserves booking-level legacy timeText on other requested days
  const legacyBooking = {
    id: 'b2',
    clientId: 'c1',
    status: 'active',
    timeText: '11:00 PM – 2:00 AM',
    daySchedule: [
      { date, service: 'Basic Visit|100', visitTimes: ['00:30'] },
      { date: tomorrow, service: 'Basic Visit|100' },
    ],
  };
  assert.deepEqual(
    nearbyDates([legacyBooking], legacyBooking.daySchedule[0], legacyBooking.daySchedule, date, 'b2', 'c1', 6, true),
    ['2026-12-25', '2026-12-26', '2026-12-27']
  );

  // #34 #3: duplicate conflicting rows in schedule return []
  const dupDays = [
    { date, service: 'Basic Visit|100' },
    { date, service: '2x Visit|200' },
  ];
  assert.deepEqual(nearbyDates([], dupDays[0], dupDays, date, null, 'c1', 6, true), []);
});
