import test from 'node:test';
import assert from 'node:assert/strict';
import { exportCurrent, readStage, recordStage, wasExported } from './phase16.js';
import { dayQueue, nextVisit } from './dailyCare.js';
import { buildMergedDateNote } from './invoiceLogic.js';

const memory = () => {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)) };
};

test('the sent button comes back only for the exact report that was shared', () => {
  const old = globalThis.localStorage;
  globalThis.localStorage = memory();
  try {
    recordStage('visit', 'draft-1', 'exported', 'rev-1');
    const hint = readStage('visit');
    assert.equal(wasExported(hint, { id: 'draft-1', revision: 'rev-1' }), true);
    assert.equal(wasExported(hint, { id: 'draft-1', revision: 'rev-2' }), false, 'changed after sharing');
    assert.equal(wasExported(hint, { id: 'draft-2', revision: 'rev-1' }), false, 'another report');
    assert.equal(wasExported(hint, null), false);
    recordStage('visit', 'draft-1', 'draft');
    assert.equal(wasExported(readStage('visit'), { id: 'draft-1', revision: 'rev-1' }), false, 'edited');
    // Shared with the version before this one, which saved no revision.
    globalThis.localStorage.setItem('pc-report-progress:visit', JSON.stringify({ id: 'draft-1', stage: 'exported' }));
    assert.equal(wasExported(readStage('visit'), { id: 'draft-1', revision: 'rev-1' }), true);
    globalThis.localStorage.setItem('pc-report-progress:visit', '{broken');
    assert.equal(readStage('visit'), null);
    assert.equal(wasExported(null, { id: 'draft-1' }), false);
  } finally { globalThis.localStorage = old; }
  const form = {}, photos = [];
  assert.equal(exportCurrent({ key: 'visit', form, photos }, 'visit', form, photos), true);
});

test('up next is the first open visit, also when the count still needs checking', () => {
  const row = (id, marks, extra) => ({ booking: { id }, name: id, times: [], uncertain: false,
    checks: marks.map((checked, i) => ({ key: '2026-12-23/' + (i + 1), checked })), ...extra });
  const rows = [row('a', [true]), row('b', [true, false]), row('c', [false])];
  const next = nextVisit(dayQueue(rows, '2026-12-23'));
  assert.equal(next.row.booking.id, 'b');
  assert.equal(next.index, 2);
  assert.equal(nextVisit(dayQueue([row('a', [true])], '2026-12-23')), undefined);
  assert.equal(nextVisit(dayQueue([row('x', [], { uncertain: true })], '2026-12-23')).row.booking.id, 'x');
});

test('invoice dates read the same as before in every month and time zone', () => {
  const zone = process.env.TZ;
  try {
    for (const tz of ['Asia/Manila', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      for (let m = 1; m <= 12; m++) {
        const date = `2026-${String(m).padStart(2, '0')}-01`;
        const text = new Date(2026, m - 1, 1).toLocaleDateString('en-PH', { month: 'long', day: 'numeric' });
        assert.equal(buildMergedDateNote([date]), `(${text})`, tz);
        const month = text.split(' ')[0];
        assert.equal(buildMergedDateNote([date, date.slice(0, 8) + '02']), `(${month} 1-2)`, tz);
      }
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
