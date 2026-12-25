import test from 'node:test';
import assert from 'node:assert/strict';
import { reportDateLabel, reportFileName } from './reportCard.js';

test('reportDateLabel formats one valid date and keeps typed ranges as typed', () => {
  assert.equal(reportDateLabel('2026-12-20'), new Date(2026, 11, 20).toLocaleDateString('en-PH', { dateStyle: 'medium' }));
  assert.equal(reportDateLabel('Dec 20-27'), 'Dec 20-27');
  assert.equal(reportDateLabel('April 12-14'), 'April 12-14');
  assert.equal(reportDateLabel('2026-02-30'), '2026-02-30');
  assert.equal(reportDateLabel(''), '—');
  assert.equal(reportDateLabel(undefined), '—');
  for (const v of ['Dec 20-27', '2026-12-20', 'Dec 31 - Jan 2', '2026-13-01']) assert.doesNotMatch(reportDateLabel(v), /Invalid/);
});

test('reportFileName is safe for typed dates and names', () => {
  assert.equal(reportFileName('Jo Garcia', '2026-12-20'), 'ReportCard_Jo Garcia_2026-12-20.png');
  assert.equal(reportFileName('Jo Garcia', 'Dec 20-27'), 'ReportCard_Jo Garcia_Dec 20-27.png');
  assert.equal(reportFileName('A/B: "C"', '12/20/2026'), 'ReportCard_A-B- -C_12-20-2026.png');
  assert.equal(reportFileName('', ''), 'ReportCard_Visit.png');
  assert.doesNotMatch(reportFileName('x', 'a\\b?c*d'), /[\\?*]/);
});
