import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatDayKey, formatLogDate, formatMonthKey, monthKey, monthRange, parseLogDate } from '@/lib/dates';

test('parseLogDate handles full ISO dates and timestamps', () => {
  assert.equal(parseLogDate('2026-09-16'), '2026-09-16');
  assert.equal(parseLogDate('2026-09-28 07:42:54'), '2026-09-28');
  assert.equal(parseLogDate('2026-09-28T07:42:54Z'), '2026-09-28');
  assert.equal(parseLogDate('2026-02-30 10:00:00'), null);
});

test('parseLogDate handles day-month-year, month-year and date fragments', () => {
  assert.equal(parseLogDate('16 Sep 2026'), '2026-09-16');
  assert.equal(parseLogDate('Sep 2026'), '2026-09-01');
  assert.equal(parseLogDate('May–Jun 2026 (incident), Aug 2026 (discovered)'), '2026-05-01');
  assert.equal(parseLogDate('4 Sep 2026 (reported)'), '2026-09-04');
});

test('parseLogDate rejects invalid and unparseable dates', () => {
  assert.equal(parseLogDate('32 Sep 2026'), null);
  assert.equal(parseLogDate('2026-13-01'), null);
  assert.equal(parseLogDate(''), null);
  assert.equal(parseLogDate('nonsense'), null);
});

test('formatLogDate normalizes to dd mmm yyyy and falls back to raw', () => {
  assert.equal(formatLogDate('2026-09-20'), '20 Sep 2026');
  assert.equal(formatLogDate('20 Sep 2026'), '20 Sep 2026');
  assert.equal(formatLogDate('2026-01-01'), '1 Jan 2026');
  assert.equal(formatLogDate('2026-09-28 07:42:54'), '28 Sep 2026');
  assert.equal(formatLogDate('nonsense'), 'nonsense');
  assert.equal(formatLogDate(''), '');
});

test('monthKey and axis labels format ISO dates', () => {
  assert.equal(monthKey('2026-09-16'), '2026-09');
  assert.equal(formatMonthKey('2026-09'), 'Sep 26');
  assert.equal(formatMonthKey('2026-01'), 'Jan 26');
  assert.equal(formatDayKey('2026-09-04'), '4 Sep');
});

test('monthRange returns contiguous months and caps the span', () => {
  assert.deepEqual(monthRange('2026-01', '2026-03'), ['2026-01', '2026-02', '2026-03']);
  assert.deepEqual(monthRange('2026-11', '2027-01'), ['2026-11', '2026-12', '2027-01']);
  const capped = monthRange('2026-01', '9999-01');
  assert.equal(capped.length, 60);
  assert.equal(capped[0], '9994-02');
  assert.equal(capped[capped.length - 1], '9999-01');
});
