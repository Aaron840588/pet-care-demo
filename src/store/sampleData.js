import { todayLocalStr } from '../utils/dates.js';
import { bookingMark } from '../utils/invoiceCheck.js';
import { importBookingLines } from '../utils/invoiceLogic.js';
import { visitKey } from '../utils/visitDays.js';
import { offsetDate } from '../utils/visitPlanning.js';

// Made-up records for the public demo. Every name, number and address is invented.
// Dates are counted from today, so the sample always looks like a working week.
const today = todayLocalStr();
const at = days => offsetDate(today, days);
const PRICES = { 'Basic Visit': 200, 'Play & Visit': 250, 'Twice-a-day Visit': 350 };

export const sampleClients = [
  { id: 'c1', name: 'Demo Client A', contact: '0917-000-0001', area: 'Lakeview', address: '1 Sample St, Lakeview',
    pets: [{ id: 'p1', name: 'Buster', type: 'Dog', feedingTime: 'After morning visit' }, { id: 'p2', name: 'Luna', type: 'Cat' }],
    gcash: '09170000001', keyStatus: 'received', keyDate: at(-3) },
  { id: 'c2', name: 'John Doe', contact: '0917-000-0002', area: 'Maple Hill', address: '2 Sample St, Maple Hill',
    pets: [{ id: 'p3', name: 'Fluffy', type: 'Cat', notes: 'Give extra play time before leaving.' }],
    gcash: '09170000002', keyStatus: 'pending' },
  { id: 'c3', name: 'Sarah Smith', contact: '0917-000-0003', area: 'Riverside', address: '3 Sample St, Riverside',
    pets: [{ id: 'p4', name: 'Max', type: 'Dog' }, { id: 'p5', name: 'Bella', type: 'Dog' }], keyStatus: 'none' },
  { id: 'c4', name: 'Lena Park', contact: '0917-000-0004', area: 'Maple Hill', address: '4 Sample St, Maple Hill',
    pets: [{ id: 'p6', name: 'Kiko', type: 'Cat' }, { id: 'p7', name: 'Nala', type: 'Cat' }], keyStatus: 'none' },
];

// One booking with the same service every day, saved the way the booking form saves it.
function stay(id, clientId, from, to, service, { status = 'active', time = '', notes = '', ticked = -1 } = {}) {
  const price = PRICES[service], days = to - from + 1, total = price * days;
  const dates = Array.from({ length: days }, (_, i) => at(from + i));
  const perDay = service.startsWith('Twice') ? 2 : 1;
  // Visits up to this day are already ticked, so Wrap up starts with nothing forgotten.
  const done = dates.filter((_, i) => from + i <= ticked).flatMap(date => Array.from({ length: perDay }, (_, i) => [visitKey(date, i + 1), true]));
  return {
    id, clientId, clientName: sampleClients.find(client => client.id === clientId).name,
    startDate: dates[0], endDate: dates.at(-1), status, timeText: time, service: `${service}|${price}`,
    days, total, finalTotal: total, discount: { mode: 'none', value: 0, label: '', appliesTo: 'service' }, notes,
    ...(done.length && { visitChecks: Object.fromEntries(done) }),
    daySchedule: dates.map(date => ({
      date, service: `${service}|${price}`, time, extraPets: 0, specialNeeds: 0, specialNeedsNote: '',
      distance: 0, extraVisit: 0, dayDiscount: 0, dayDiscountNote: '', discounts: {},
    })),
  };
}

export const sampleBookings = [
  stay('b1', 'c1', 0, 0, 'Basic Visit', { time: '10:00 AM', notes: 'Buster eats after the visit. Check Luna water bowl before leaving.' }),
  stay('b2', 'c2', 0, 0, 'Play & Visit', { status: 'pending', time: '2:00 PM', notes: 'Fluffy likes playtime first, then food.' }),
  stay('b3', 'c3', -1, 3, 'Twice-a-day Visit'),
  stay('b4', 'c4', 1, 4, 'Basic Visit', { status: 'pending', time: '9:00 AM' }),
  stay('b5', 'c1', 2, 5, 'Basic Visit', { status: 'pending', time: '10:00 AM' }),
  stay('b6', 'c2', 6, 8, 'Play & Visit', { status: 'tentative' }),
  stay('b7', 'c4', -12, -10, 'Basic Visit', { status: 'done' }),
  stay('b8', 'c3', -38, -34, 'Twice-a-day Visit', { status: 'done' }),
  stay('b9', 'c2', -68, -65, 'Play & Visit', { status: 'done' }),
];

// Built with the same steps as Invoice Builder, so a later change to the booking is noticed.
function invoice(id, booking, saved, money = {}) {
  const client = sampleClients.find(row => row.id === booking.clientId);
  const lineItems = importBookingLines(booking).map((line, i) => ({ ...line, id: `${id}-line-${i + 1}` }));
  const when = new Date(`${saved}T12:00:00`);
  return {
    id, clientId: client.id, bookingId: booking.id, bookingMark: bookingMark(booking), dateSaved: saved,
    gcash: '09170000000', toName: client.name, pets: client.pets.map(pet => pet.name).join(', '),
    baseServiceName: lineItems.map(line => line.customName).join(', '),
    total: booking.total, paid: 0, tip: 0, ...money, lineItems,
    createdAt: { toDate: () => when, toMillis: () => when.getTime() },
  };
}

const booked = id => sampleBookings.find(row => row.id === id);
export const sampleInvoices = [
  invoice('i1', booked('b1'), today),
  invoice('i2', booked('b7'), at(-10), { paid: 400 }),
  invoice('i3', booked('b8'), at(-34), { paid: 1750, tip: 100 }),
  invoice('i4', booked('b9'), at(-65), { paid: 1000 }),
];

export const sampleReminders = [
  { id: 'r1', text: 'Give Buster his meds', done: false },
  { id: 'r2', text: 'Buy more treats', done: false, date: today },
];

export const sampleErrands = [
  { id: 'e1', title: 'Buy cat food', amount: 500, clientId: 'c2', status: 'pending', isBilled: false, date: today },
];

export const sampleOwnPets = [
  { id: 'op1', name: 'Sample Rescue Cat', type: 'Cat', sex: 'Female', birthday: '', color: 'Tortoiseshell',
    isSick: true, sickStartedAt: at(-20), sicknessNotes: 'Under observation. Appetite and meds need tracking.',
    vaccinesUpdated: false, lastVaccineDate: '', nextVaccineDate: at(-5),
    vaccineNotes: 'Confirm the schedule once the vet clears it.', notes: 'Donation-supported care.' },
];

export const sampleDonations = [
  { id: 'd1', petId: 'op1', donorName: 'Sample Donor', amount: 1250, rawDate: today, referenceNumber: '123456789012',
    channel: 'GCash', notes: 'Example receipt', rawText: 'You received PHP 1,250.00 from SAMPLE DONOR Ref No. 1234 5678 9012',
    screenshotName: 'sample-receipt.png', dateRecorded: today },
];
