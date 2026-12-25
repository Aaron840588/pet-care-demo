import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getOwnPetCareStatus,
  parseGcashDonationText,
} from './ownPetLogic.js';

test('parseGcashDonationText extracts received donation details from screenshot OCR text', () => {
  const parsed = parseGcashDonationText(`
    GCash
    You received PHP 1,250.00 from JUAN DELA CRUZ
    Ref No. 1234 5678 9012
    June 5, 2026 10:42 AM
  `);

  assert.equal(parsed.amount, 1250);
  assert.equal(parsed.donorName, 'JUAN DELA CRUZ');
  assert.equal(parsed.referenceNumber, '123456789012');
  assert.equal(parsed.rawDate, 'June 5, 2026 10:42 AM');
});

test('parseGcashDonationText handles peso symbol and compact reference labels', () => {
  const parsed = parseGcashDonationText(`
    Amount
    \u20b1500.00
    From: Maria Santos
    Reference No: 987654321
  `);

  assert.equal(parsed.amount, 500);
  assert.equal(parsed.donorName, 'Maria Santos');
  assert.equal(parsed.referenceNumber, '987654321');
});

test('getOwnPetCareStatus prioritizes active sickness then vaccine due dates', () => {
  assert.equal(getOwnPetCareStatus({
    isSick: true,
    sickStartedAt: '2026-06-01',
    vaccinesUpdated: true,
    nextVaccineDate: '2026-07-20',
  }, '2026-06-05').key, 'sick');

  assert.equal(getOwnPetCareStatus({
    vaccinesUpdated: true,
    nextVaccineDate: '2026-06-20',
  }, '2026-06-05').key, 'vaccine_due_soon');

  assert.equal(getOwnPetCareStatus({
    vaccinesUpdated: false,
    nextVaccineDate: '2026-05-20',
  }, '2026-06-05').key, 'vaccine_overdue');
});

test('parseGcashDonationText reads "Ref. No." references and ignores a stray "p" before numbers', () => {
  const sms = parseGcashDonationText('You have received PHP 500.00 of GCash from JUAN DELA CRUZ w/ MSG: for cats. Your new balance is PHP 1,234.56. Ref. No. 1234567890123. Dec 18, 2026 10:42 AM');
  assert.equal(sms.amount, 500);
  assert.equal(sms.referenceNumber, '1234567890123');
  assert.equal(sms.donorName, 'JUAN DELA CRUZ');
  assert.equal(sms.rawDate, 'Dec 18, 2026 10:42 AM');

  const express = parseGcashDonationText('Express Send\nJU*N DE*A C.\n+63 917 123 4567\nAmount 1,000.00\nTotal Amount Sent ₱1,000.00\nRef No. 5012 345 678901 Dec 18, 2026 10:42 AM');
  assert.equal(express.amount, 1000);
  assert.equal(express.referenceNumber, '5012345678901');

  const received = parseGcashDonationText('Received money\nfrom Maria Santos\nAmount\n₱250.00\nRef No. 9012 3456 7890\nDec 18, 2026 9:15 PM');
  assert.equal(received.amount, 250);
  assert.equal(received.donorName, 'Maria Santos');
  assert.equal(received.referenceNumber, '901234567890');

  const sent = parseGcashDonationText('GCash Ref No. 7001 234 567890 Dec 17, 2026 2:03 PM Sent to SA**E S. Amount P 2,000.00');
  assert.equal(sent.amount, 2000);
  assert.equal(sent.referenceNumber, '7001234567890');

  assert.equal(parseGcashDonationText('Step 1 of 2 Amount 300 Php').amount, 300);
  assert.equal(parseGcashDonationText('Step 1 of 2').amount, 0);
  assert.equal(parseGcashDonationText('Ref. 12345678').referenceNumber, '12345678');
});
