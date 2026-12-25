import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { errandsToUnbill } from './errandBilling.js';

const invoice = { id: 'inv1', lineItems: [
  { customName: 'Basic Visit' },
  { customName: 'Cat food', _errandId: 'e1', isErrand: true },
  { customName: 'Litter', _errandId: 'e2', isErrand: true },
] };

test('deleting an invoice unbills only its own billed errands', () => {
  const errands = [
    { id: 'e1', isBilled: true },
    { id: 'e2', isBilled: true },
    { id: 'e3', isBilled: true },
  ];
  assert.deepEqual(errandsToUnbill(invoice, [invoice], errands), ['e1', 'e2']);
});

test('an errand billed on another invoice stays billed', () => {
  const other = { id: 'inv2', lineItems: [{ _errandId: 'e2' }] };
  const errands = [{ id: 'e1', isBilled: true }, { id: 'e2', isBilled: true }];
  assert.deepEqual(errandsToUnbill(invoice, [invoice, other], errands), ['e1']);
});

test('deleted or already unbilled errands are skipped so the delete cannot fail', () => {
  assert.deepEqual(errandsToUnbill(invoice, [invoice], [{ id: 'e2', isBilled: false }]), []);
});

test('old invoices without errand lines unbill nothing', () => {
  assert.deepEqual(errandsToUnbill({ id: 'old', total: 500 }, [], [{ id: 'e1', isBilled: true }]), []);
  assert.deepEqual(errandsToUnbill({ id: 'old', lineItems: [null, {}] }, [], [{ id: 'e1', isBilled: true }]), []);
});

test('first saves stay offline-capable while recovery and deletion check the server atomically', () => {
  const writes = readFileSync(new URL('../store/invoiceWrites.js', import.meta.url), 'utf8');
  assert.match(writes, /'draft-' \+ data\.sourceDraftId/);
  const firstSave = writes.slice(writes.indexOf('export function saveInvoiceWithErrands'), writes.indexOf('function sameInvoice'));
  assert.match(firstSave, /writeBatch\(db\)/);
  assert.match(firstSave, /batch\.commit\(\)/);
  assert.doesNotMatch(firstSave, /addDoc|runTransaction/);
  assert.match(writes, /createRecovered[\s\S]+tx\.get\(ref\)[\s\S]+tx\.set\(ref/);
  assert.match(writes, /deleteInvoiceAndUnbill[\s\S]+tx\.get\(ref\)[\s\S]+tx\.delete\(ref\)/);
  const context = readFileSync(new URL('../store/DataContext.jsx', import.meta.url), 'utf8');
  assert.match(context, /saveInvoiceWithErrands\(db, invoices, invoice, ids\)/);
  assert.match(context, /deleteInvoiceAndUnbill\(db, invoice, invoices, errands\)/);
  assert.match(context, /setDoc\(doc\(db, 'bookings', fixedId\)/);
});

test('booking requests do not hang on weak signal', () => {
  const sheet = readFileSync(new URL('../features/schedule/QuickRequest.jsx', import.meta.url), 'utf8');
  assert.match(sheet, /const verify = await draft\.requiresCheck\(\)/);
  assert.match(sheet, /const write = addBooking\(requestBooking\([\s\S]*?\), verify\)/);
  assert.match(sheet, /verify \? await write\.then\(.*?\) : await settleWrite\(write,/);
  assert.match(sheet, /finish\(outcome === 'queued' \? write : null\)/);
  assert.match(sheet, /const confirmation = updateBooking\(booking\.id/);
  assert.match(sheet, /await settleWrite\(confirmation\)/);
});
