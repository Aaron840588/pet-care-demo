import test from 'node:test';
import assert from 'node:assert/strict';

import { extractPhone, petMeds } from './phone.js';
import { fmtKeyDate } from './keyTrackerLogic.js';
import { getOwnPetCareStatus, parseGcashDonationText, parseMoneyAmount } from './ownPetLogic.js';
import { petEditConflict } from './petReminders.js';
import { rememberReport, recentReport, yesterdayReport } from './reportCopy.js';
import { profileOf, profilePatch } from './clientNotes.js';
import { downloadImage } from './share.js';

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };
};

test('extractPhone parses first valid number from free-text contact fields', () => {
  assert.equal(extractPhone('0917-111-2222 / 0918-333-4444'), '09171112222');
  assert.equal(extractPhone('Viber: +63 (917) 555-6789 | call after 5pm'), '+639175556789');
  assert.equal(extractPhone('@maria2024'), '');
  assert.equal(extractPhone('+'), '');
  assert.equal(extractPhone(''), '');
  assert.equal(extractPhone('12345'), '');
  assert.equal(extractPhone(null), '');
});

test('petMeds normalizes both legacy string items and structured medication objects', () => {
  const meds = petMeds({
    medications: [
      'Insulin',
      '  ',
      null,
      { id: 'm1', name: ' Co-Amoxiclav ', dose: '1 mL', frequency: 'BID', instructions: 'After food' },
      { id: 'm2', name: '   ', dose: '2 mL' },
    ],
  });
  assert.deepEqual(meds, [
    { name: 'Insulin', dose: '', frequency: '', instructions: '' },
    { id: 'm1', name: 'Co-Amoxiclav', dose: '1 mL', frequency: 'BID', instructions: 'After food' },
  ]);
  assert.deepEqual(petMeds('legacy-pet-string'), []);
  assert.deepEqual(petMeds({}), []);
});

test('fmtKeyDate rejects rolled-over invalid calendar dates', () => {
  assert.equal(fmtKeyDate('2026-02-31'), null);
  assert.equal(fmtKeyDate('2026-02-31T03:15:00.000Z'), null);
  assert.equal(fmtKeyDate('2026-04-31'), null);
  assert.equal(fmtKeyDate('2024-02-29'), 'Feb 29, 2024');
  assert.equal(fmtKeyDate('2026-12-18'), 'Dec 18, 2026');
});

test('getOwnPetCareStatus never labels future vaccine as overdue and validates dates', () => {
  const futureUnupdated = getOwnPetCareStatus(
    { vaccinesUpdated: false, nextVaccineDate: '2026-07-15' },
    '2026-06-05',
  );
  assert.equal(futureUnupdated.key, 'vaccine_overdue');
  assert.equal(futureUnupdated.tone, 'warning');
  assert.equal(futureUnupdated.label, 'Vaccine needs update · Next July 15, 2026');
  assert.doesNotMatch(futureUnupdated.label, /overdue/i);

  const overdue = getOwnPetCareStatus(
    { vaccinesUpdated: true, nextVaccineDate: '2026-05-20' },
    '2026-06-05',
  );
  assert.equal(overdue.key, 'vaccine_overdue');
  assert.equal(overdue.label, 'Vaccine overdue: May 20, 2026');

  const invalidDate = getOwnPetCareStatus(
    { vaccinesUpdated: true, nextVaccineDate: '2026-02-31' },
    '2026-06-05',
  );
  assert.equal(invalidDate.key, 'ok');

  const sick = getOwnPetCareStatus(
    { isSick: true, sickStartedAt: '2026-06-01', vaccinesUpdated: false },
    '2026-06-05',
  );
  assert.equal(sick.key, 'sick');
  assert.equal(sick.label, 'Sick since June 1, 2026');
});

test('parseGcashDonationText keeps multiline refs clean, matches Sept, and ignores fees', () => {
  const multiline = parseGcashDonationText(
    'Express Send\nFee PHP 0.00\nAmount PHP 750.50\nFrom: Ana Reyes Sept 5, 2026 8:30 AM\nRef No. 9012 3456 7890\n2026-09-05\n123456',
  );
  assert.equal(multiline.amount, 750.5);
  assert.equal(multiline.referenceNumber, '901234567890');
  assert.equal(multiline.rawDate, 'Sept 5, 2026 8:30 AM');
  assert.equal(multiline.donorName, 'Ana Reyes');

  assert.equal(parseMoneyAmount('Service Fee ₱15.00\nTotal Amount ₱500.00'), 500);
  assert.equal(parseMoneyAmount('Fee: PHP 0.00\nYou received PHP 1,200.00'), 1200);
  assert.equal(parseGcashDonationText('September 12, 2026\nPHP 300.00').rawDate, 'September 12, 2026');
});

test('recentReport finds saved reports up to 3 days back and keeps isolation', () => {
  const store = memoryStorage();
  const base = {
    clientId: 'c1',
    petNames: 'Mochi',
    visitIndex: 1,
    visitDate: '2026-12-10',
    energy: 'Calm',
    observations: 'Ate well',
    message: 'All good!',
    checkedTasks: { fed: true },
  };
  rememberReport(store, 'owner', base);

  assert.equal(yesterdayReport(store, 'owner', { ...base, visitDate: '2026-12-12' }), null);

  const twoDaysLater = recentReport(store, 'owner', { ...base, visitDate: '2026-12-12' }, 3);
  assert.equal(twoDaysLater.copiedFrom, '2026-12-10');
  assert.equal(twoDaysLater.message, 'All good!');
  assert.deepEqual(twoDaysLater.checkedTasks, {});

  const fourDaysLater = recentReport(store, 'owner', { ...base, visitDate: '2026-12-14' }, 3);
  assert.equal(fourDaysLater, null);

  assert.equal(recentReport(store, 'other-owner', { ...base, visitDate: '2026-12-12' }, 3), null);
  assert.equal(recentReport(store, 'owner', { ...base, petNames: 'Luna', visitDate: '2026-12-12' }, 3), null);
  assert.equal(recentReport(store, 'owner', { ...base, visitIndex: 2, visitDate: '2026-12-12' }, 3), null);
  assert.equal(yesterdayReport(store, 'owner', { ...base, visitDate: '2026-12-11' }).copiedFrom, '2026-12-10');
});

test('profileOf supports legacy phone without polluting profilePatch', () => {
  const legacy = { id: 'c1', name: 'Maria', phone: '0917-222-3333', area: 'East', pets: [] };
  const original = profileOf(legacy);
  assert.equal(original.contact, '0917-222-3333');

  const patch = profilePatch(original, { ...original, area: 'West' }, legacy);
  assert.deepEqual(patch, { area: 'West' });

  const both = profileOf({ name: 'Maria', contact: '0918-000-1111', phone: '0917-222-3333' });
  assert.equal(both.contact, '0918-000-1111');
});

test('downloadImage uses Blob object URL and schedules revocation', () => {
  const origDocument = globalThis.document;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origSetTimeout = globalThis.setTimeout;

  let clickedLink = null;
  let appended = false;
  let removed = false;
  let revokedUrl = null;
  let scheduledDelay = null;
  const callbacks = [];

  globalThis.document = {
    createElement: () => ({ click() { clickedLink = { href: this.href, download: this.download }; } }),
    body: {
      appendChild: () => { appended = true; },
      removeChild: () => { removed = true; },
    },
  };
  URL.createObjectURL = (blob) => {
    assert.ok(blob instanceof Blob);
    assert.equal(blob.type, 'image/png');
    return 'blob:test-report-url';
  };
  URL.revokeObjectURL = (url) => { revokedUrl = url; };
  globalThis.setTimeout = (fn, delay) => {
    scheduledDelay = delay;
    callbacks.push(fn);
    return 1;
  };

  try {
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    downloadImage(tinyPng, 'report.png');
    assert.equal(appended, true);
    assert.equal(removed, true);
    assert.equal(clickedLink.href, 'blob:test-report-url');
    assert.equal(clickedLink.download, 'report.png');
    assert.equal(scheduledDelay, 30000);
    callbacks.forEach(fn => fn());
    assert.equal(revokedUrl, 'blob:test-report-url');
  } finally {
    globalThis.document = origDocument;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    globalThis.setTimeout = origSetTimeout;
  }
});

test('petEditConflict pairs vaccine and sick fields while preserving unrelated edits', () => {
  const base = {
    name: 'Mochi',
    vaccinesUpdated: true,
    lastVaccineDate: '2026-01-10',
    nextVaccineDate: '2027-01-10',
    vaccineNotes: 'Anti-rabies',
    isSick: false,
    sickStartedAt: '',
    sicknessNotes: '',
    sickNotes: '',
  };

  assert.equal(petEditConflict(base, { nextVaccineDate: '2027-02-01' }, { ...base, vaccinesUpdated: false }), true);
  assert.equal(petEditConflict(base, { vaccineNotes: '5-in-1' }, { ...base, lastVaccineDate: '2026-06-01' }), true);
  assert.equal(petEditConflict(base, { nextVaccineDate: '2027-02-01' }, { ...base, name: 'Mochi Jr.' }), false);
  assert.equal(petEditConflict(base, { isSick: true }, { ...base, sickNotes: 'Fever' }), true);
  assert.equal(petEditConflict(base, { isSick: true }, { ...base, sicknessNotes: 'Lethargic' }), true);
  assert.equal(petEditConflict(base, { isSick: true }, { ...base, sickStartedAt: '2026-12-01' }), true);
  assert.equal(petEditConflict(base, { isSick: true }, { ...base, name: 'Mochi Jr.' }), false);
  assert.equal(petEditConflict(base, { name: 'Renamed' }, { ...base, vaccinesUpdated: false, isSick: true }), false);
});

test('recentReport safely returns null on malformed stored JSON', () => {
  const store = memoryStorage();
  const key = JSON.stringify(['pc-report-copy-v1', 'owner', 'c1', 'Mochi', 1]);
  store.setItem(key, '{not-valid-json');
  assert.equal(
    recentReport(store, 'owner', { clientId: 'c1', petNames: 'Mochi', visitIndex: 1, visitDate: '2026-12-12' }, 3),
    null,
  );
});
