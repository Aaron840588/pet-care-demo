import test from 'node:test';
import assert from 'node:assert/strict';
import { editablePets, changeMedication, validatePets } from './petEditor.js';
import { profileOf, profilePatch } from './clientNotes.js';
import { billingChoices, billingWarning, filterChoices, billingStatus } from './billingLookup.js';
import { reportWeek, reportKey } from './reportQueue.js';
import { clientBalances, summarizeInvoices } from './earnings.js';

test('legacy pet names and extra fields survive isolated medication edits', () => {
  const raw = ['Coco', {name:'Sunny', legacy:1, medications:['Alpha',{name:'Beta',id:'b',other:1},{name:'Gamma',id:'b'}]}];
  const copy = structuredClone(raw);
  const pets = editablePets(raw);
  assert.equal(pets[0].name,'Coco');
  assert.equal(validatePets(pets),'');
  const meds = pets[1].medications;
  assert.equal(new Set(meds.map(m => m.id)).size,3);
  const edited = changeMedication(pets,pets[1].id,meds[0].id,{name:'New'});
  const removed = changeMedication(edited,pets[1].id,meds[2].id,null);
  assert.deepEqual(removed[1].medications.map(m => m.name),['New','Beta']);
  assert.equal(removed[1].medications[1].other,1);
  assert.equal(removed[1].legacy,1);
  assert.deepEqual(raw,copy);
  assert.throws(() => editablePets([{name:'Sunny',medications:{}}]));
  assert.ok(validatePets(editablePets([' '])));
});

test('pet saves reject stale pets but retain concurrent key changes', () => {
  const raw = {pets:['Coco'],keyStatus:'pending'};
  const original = profileOf(raw);
  const edited = {...original,pets:editablePets(raw.pets)};
  assert.throws(() => profilePatch(original,edited,{...raw,pets:['Other']}));
  assert.deepEqual(profilePatch(original,edited,{...raw,keyStatus:'received'}),{pets:edited.pets});
  const patch = profilePatch(original,{...original,keyStatus:'received'},{...raw,keyStatusHistory:[{status:'pending'}]});
  assert.deepEqual(patch.keyStatusHistory.map(row => row.status),['pending','received']);
  assert.match(patch.keyStatusHistory[1].changedAt,/^\d{4}-\d\d-\d\d$/);
});

const clients = [{name:'Kit',id:'k',pets:['Coco']}];
const visits = [{clientId:'k',id:'old',date:'2026-12-30',status:'tentative'},
  {clientId:'k',id:'multi',status:'done',daySchedule:['2026-12-29','2027-01-01'].map(date => ({date}))}];
test('billing searches pet names and actual visit dates, including legacy dates', () => {
  const rows = billingChoices(clients,visits,[{bookingId:'old'}]).bookings;
  const matches = filterChoices(rows,'kit coco','2026-12-30');
  assert.equal(matches.length,1);
  assert.match(billingWarning(matches[0].booking,matches[0].linked),/To confirm.*Already invoiced/);
  assert.equal(filterChoices(rows,'','2026-12-31').length,0);
  assert.equal(filterChoices(rows,'','2027-01-01')[0].id,'multi');
});

test('earlier reports skip gaps and tentative visits across the year boundary', () => {
  const week = reportWeek([...visits,...visits],'2027-01-02');
  assert.deepEqual(week.rows.map(r => r.date),['2027-01-01','2026-12-29']);
  assert.equal(reportWeek(visits,'2027-01-02',1).rows.length,0);
  assert.equal(reportKey('u','d','i'),JSON.stringify(['pc-report','u','d','i']));
});

test('invoice filters leave all history, tips and undated records intact', () => {
  const rows = Array.from({length:705},(_,i) => ({id:String(i),clientId:'k',total:2,paid:i%3,tip:1}));
  const before = summarizeInvoices(rows);
  for (const status of ['Paid','Partial','Unpaid']) assert.equal(rows.filter(i => billingStatus(i) === status).length,235);
  const [card] = clientBalances(clients,rows,true);
  assert.equal(card.rows.length,705);
  assert.deepEqual(summarizeInvoices(card.rows),before);
  assert.equal(before.collected,1410);
});

test('whole-field legacy pet names survive opening Pet Bios, including commas', () => {
  const raw = { pets: 'Coco, Jr.' };
  const original = profileOf(raw);
  const pets = editablePets(raw.pets);
  assert.equal(pets.length, 1);
  assert.equal(pets[0].name, raw.pets);
  assert.equal(validatePets(pets), '');
  assert.equal(profilePatch(original, { ...original, pets }, raw).pets[0].name, raw.pets);
  assert.throws(() => profilePatch(original, { ...original, pets }, { pets: 'New' }));
  assert.deepEqual(editablePets(''), []);
  assert.throws(() => editablePets({ bad: 'data' }));
});
