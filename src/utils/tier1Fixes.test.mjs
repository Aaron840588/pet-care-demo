import test from 'node:test';
import assert from 'node:assert/strict';
import { glanceWeek } from './glance.js';
import { reviewYear, reviewYears, serviceTotals } from './yearReview.js';
import { getDateParts, dateSortValue, fmtDate } from './dates.js';
import { mergeServices } from './backup.js';
import { settleWrite } from './offlineWrite.js';
import { createBackStack } from './backStack.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 10));

function makeFakeWindow() {
  const listeners = new Map();
  const entries = [{ base: true }];
  let idx = 0;
  let pushCount = 0;
  let backCount = 0;

  const emitPop = () => {
    const set = listeners.get('popstate');
    if (!set) return;
    for (const fn of [...set]) fn({ state: entries[idx] });
  };

  const win = {
    history: {
      get state() {
        return entries[idx];
      },
      pushState(state) {
        entries.splice(idx + 1);
        entries.push(state);
        idx = entries.length - 1;
        pushCount += 1;
      },
      back() {
        backCount += 1;
        if (idx === 0) return;
        setTimeout(() => {
          if (idx > 0) {
            idx -= 1;
            emitPop();
          }
        }, 0);
      },
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    // Test helpers
    userBack() {
      if (idx === 0) return false;
      idx -= 1;
      emitPop();
      return true;
    },
    get depth() {
      return idx;
    },
    get pushCount() {
      return pushCount;
    },
    get backCount() {
      return backCount;
    },
    get current() {
      return entries[idx];
    },
  };
  return win;
}

test('glanceWeek handles legacy string client.pets without throwing', () => {
  const clients = [{ id: 'c1', name: 'Ana', pets: 'Luna, Mochi', area: 'Makati' }];
  const bookings = [{ id: 'b1', clientId: 'c1', startDate: '2026-12-19', endDate: '2026-12-19', status: 'pending' }];
  const summary = glanceWeek(bookings, clients, '2026-12-19', 0);
  const today = summary.days[0];
  assert.equal(today.bookings, 1);
  assert.deepEqual(today.areas[0].rows[0].pets, ['Luna, Mochi']);
  assert.equal(today.pets, 1);
});

test('reviewYear handles legacy string client.pets and uses calcSavedLine for unflagged errand lines', () => {
  const clients = [{ id: 'c1', name: 'Ana', pets: 'Luna, Mochi' }];
  const bookings = [
    { id: 'b1', clientId: 'c1', daySchedule: [{ date: '2024-03-10', service: 'Basic Visit|200' }], status: 'done' },
  ];
  const invoices = [
    {
      id: 'i1',
      clientId: 'c1',
      toName: 'Ana',
      dateSaved: '2026-05-01',
      total: 150,
      paid: 150,
      lineItems: [
        { customName: 'Errand: Pet food', days: 3, customRate: 150, amount: 150 },
      ],
    },
  ];

  const years = reviewYears({ invoices, bookings }, new Date('2026-12-19T12:00:00Z'));
  assert.ok(years.includes(2024), 'should include year appearing only inside booking.daySchedule');

  const totals = serviceTotals(invoices);
  assert.deepEqual(totals, [{ name: 'Errands & Pabili', amount: 150, days: 0 }]);

  const review2026 = reviewYear({ invoices, bookings, clients }, 2026);
  assert.deepEqual(review2026.pets, ['Luna, Mochi']);
  assert.deepEqual(review2026.services, [{ name: 'Errands & Pabili', amount: 150, days: 0 }]);
});

test('dates utilities accept ISO timestamps and legacy unpadded dates, reject invalid calendar dates', () => {
  assert.deepEqual(getDateParts('2026-06-15T09:00:00Z'), { y: 2026, m: 6, d: 15 });
  assert.deepEqual(getDateParts('2026-3-2'), { y: 2026, m: 3, d: 2 });
  assert.equal(getDateParts('2025-02-30'), null);
  assert.equal(getDateParts('2026-13-01'), null);
  assert.equal(dateSortValue('2025-02-30'), 0);
  assert.ok(dateSortValue('2026-06-15T09:00:00Z') > dateSortValue('2026-3-2'));
  assert.equal(fmtDate('2025-02-30'), '—');
  assert.match(fmtDate('2026-06-15T09:00:00Z'), /June 15, 2026/);
  assert.match(fmtDate('2026-3-2'), /March 2, 2026/);
});

test('mergeServices only appends missing service IDs and never overwrites current prices', () => {
  const current = [{ id: '1', name: 'Basic Visit', price: 250, defaultSub: 'up to 2 pets' }];
  const restored = [
    { id: '1', name: 'Old Basic Visit', price: 150, defaultSub: 'legacy' },
    { id: 1, name: 'Numeric ID Match', price: 100 },
    { id: '2', name: 'Play & Visit', price: 300 },
  ];
  const merged = mergeServices(current, restored);
  assert.deepEqual(merged, [
    { id: '1', name: 'Basic Visit', price: 250, defaultSub: 'up to 2 pets' },
    { id: '2', name: 'Play & Visit', price: 300 },
  ]);
});

test('settleWrite calls onLateError only after queued wins, never on early rejection', async () => {
  const origError = console.error;
  console.error = () => {};
  try {
    // 1. Offline delayed rejection -> returns 'queued', then invokes onLateError.
    let lateErrOffline = null;
    let rejectOffline;
    const offlineWrite = new Promise((_, reject) => { rejectOffline = reject; });
    const offlineOutcome = await settleWrite(offlineWrite, {
      isOnline: () => false,
      onLateError: err => { lateErrOffline = err; },
    });
    assert.equal(offlineOutcome, 'queued');
    assert.equal(lateErrOffline, null);
    const offlineBoom = new Error('offline fail');
    rejectOffline(offlineBoom);
    await flush();
    assert.equal(lateErrOffline, offlineBoom);

    // 2. Online slow write rejecting after wait expires -> returns 'queued', then invokes onLateError.
    let lateErrSlow = null;
    let rejectSlow;
    const slowWrite = new Promise((_, reject) => { rejectSlow = reject; });
    const slowOutcome = await settleWrite(slowWrite, {
      isOnline: () => true,
      wait: 15,
      onLateError: err => { lateErrSlow = err; },
    });
    assert.equal(slowOutcome, 'queued');
    const slowBoom = new Error('slow fail');
    rejectSlow(slowBoom);
    await flush();
    assert.equal(lateErrSlow, slowBoom);

    // 3. Early rejection before wait expires -> caller catches it, onLateError is NOT called.
    let lateErrEarly = null;
    const earlyBoom = new Error('early fail');
    await assert.rejects(
      settleWrite(Promise.reject(earlyBoom), {
        isOnline: () => true,
        wait: 200,
        onLateError: err => { lateErrEarly = err; },
      }),
      err => err === earlyBoom,
    );
    await flush();
    assert.equal(lateErrEarly, null);
  } finally {
    console.error = origError;
  }
});

// Back can require several sequential popstate events. Wait for the
// actual drain instead of assuming all of them fit into a 10 ms timer.
async function settleStack(stack) {
  await Promise.resolve();
  await stack._drain();
  await new Promise(resolve => setImmediate(resolve));
}

test('createBackStack handles single, simultaneous parent-before-child, nested unwind, return false, and re-open', async () => {
  // Single open/close
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    const close = stack.register(() => {});
    await settleStack(stack);
    assert.equal(win.pushCount, 1);
    assert.equal(win.depth, 1);
    close();
    await settleStack(stack);
    assert.equal(win.depth, 0);
    assert.equal(win.current.base, true);
    assert.equal(stack._stack.length, 0);
  }

  // Parent unmounts before child (simultaneous unmount leaves 0 orphans)
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    const closeParent = stack.register(() => {});
    await settleStack(stack);
    const closeChild = stack.register(() => {});
    await settleStack(stack);
    assert.equal(win.depth, 2);
    closeParent();
    closeChild();
    await settleStack(stack);
    assert.equal(win.depth, 0);
    assert.equal(win.current.base, true);
    assert.equal(stack._pending.size, 0);
  }

  // 3 nested sheets unwind cleanly
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    const c1 = stack.register(() => {});
    await settleStack(stack);
    const c2 = stack.register(() => {});
    await settleStack(stack);
    const c3 = stack.register(() => {});
    await settleStack(stack);
    assert.equal(win.depth, 3);
    c1();
    c2();
    c3();
    await settleStack(stack);
    assert.equal(win.depth, 0);
    assert.equal(win.current.base, true);
  }

  // User Back closes top only; return false re-pushes token and keeps sheet active
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    let allowChildClose = false;
    let parentClosed = false;
    let childCloseCalls = 0;
    stack.register(() => { parentClosed = true; });
    await settleStack(stack);
    const closeChild = stack.register(() => {
      childCloseCalls += 1;
      return allowChildClose ? true : false;
    });
    await settleStack(stack);
    assert.equal(win.depth, 2);

    win.userBack();
    assert.equal(childCloseCalls, 1);
    assert.equal(parentClosed, false);
    assert.equal(win.depth, 2);
    assert.equal(stack._stack.length, 2);

    allowChildClose = true;
    win.userBack();
    assert.equal(childCloseCalls, 2);
    assert.equal(parentClosed, false);
    assert.equal(win.depth, 1);
    closeChild();
    await settleStack(stack);
  }

  // Close-then-open awaits unwind before pushing next sheet token
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    const closeFirst = stack.register(() => {});
    await settleStack(stack);
    const firstToken = win.current.appSheet;
    closeFirst();
    const closeSecond = stack.register(() => {});
    await settleStack(stack);
    assert.equal(win.depth, 1);
    assert.notEqual(win.current.appSheet, firstToken);
    closeSecond();
    await settleStack(stack);
    assert.equal(win.depth, 0);
  }

  // Dual-dirty interior unmount: unmount interior (pet) under top (don), then unmount don -> 1 Back triggers ws
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    let wsBacked = 0;
    const closeWs = stack.register(() => { wsBacked += 1; });
    await settleStack(stack);
    const closePet = stack.register(() => {});
    await settleStack(stack);
    const closeDon = stack.register(() => {});
    await settleStack(stack);
    assert.equal(win.depth, 3);

    closePet();
    await settleStack(stack);
    assert.equal(win.depth, 3);
    assert.equal(stack._pending.size, 1);

    closeDon();
    await settleStack(stack);
    assert.equal(win.depth, 1);
    assert.equal(stack._pending.size, 0);

    win.userBack();
    assert.equal(wsBacked, 1);
    assert.equal(win.depth, 0);
    closeWs();
    await settleStack(stack);
  }

  // Dual-dirty interior unmount: unmount interior (pet) under top (don), then user Back closes don -> next Back immediately triggers ws
  {
    const win = makeFakeWindow();
    const stack = createBackStack(win);
    let wsBacked = 0;
    let donBacked = 0;
    let closeDon;
    const closeWs = stack.register(() => { wsBacked += 1; });
    await settleStack(stack);
    const closePet = stack.register(() => {});
    await settleStack(stack);
    closeDon = stack.register(() => {
      donBacked += 1;
      closeDon();
    });
    await settleStack(stack);
    assert.equal(win.depth, 3);

    closePet();
    await settleStack(stack);
    assert.equal(win.depth, 3);

    // 1st Back closes don and drains dead interior pet entry down to ws
    win.userBack();
    await settleStack(stack);
    assert.equal(donBacked, 1);
    assert.equal(wsBacked, 0);
    assert.equal(win.depth, 1);
    assert.equal(stack._pending.size, 0);

    // 2nd Back immediately triggers ws
    win.userBack();
    assert.equal(wsBacked, 1);
    assert.equal(win.depth, 0);
    closeWs();
    await settleStack(stack);
  }
});
