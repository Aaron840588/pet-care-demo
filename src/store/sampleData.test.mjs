import test from 'node:test';
import assert from 'node:assert/strict';
import { invoicesToCheck } from '../utils/invoiceCheck.js';
import { calcSavedLine } from '../utils/calculations.js';
import { sampleBookings, sampleClients, sampleInvoices } from './sampleData.js';

test('sample invoices match their bookings', () => {
  assert.equal(invoicesToCheck(sampleInvoices, sampleBookings).size, 0);
  for (const row of sampleInvoices) {
    assert.equal(row.lineItems.reduce((sum, line) => sum + calcSavedLine(line).finalAmount, 0), row.total);
    assert.ok(row.paid <= row.total);
  }
});

test('sample contacts are placeholders', () => {
  for (const client of sampleClients) {
    assert.match(client.contact, /^0917-000-000\d$/);
    assert.match(client.address, /Sample St/);
  }
});
