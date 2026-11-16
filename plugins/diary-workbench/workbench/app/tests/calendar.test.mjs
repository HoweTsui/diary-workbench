import test from 'node:test';
import assert from 'node:assert/strict';
import { monthDays, pickRange, shiftMonth } from '../src/calendar.mjs';
import { dateRange, weekDates } from '../src/model.mjs';

test('calendar is a bounded Monday-first grid including leap day and adjacent months', () => {
  const dates = monthDays('2028-02-19');
  assert.equal(dates.length, 42);
  assert.equal(dates[0], '2028-01-31');
  assert.ok(dates.includes('2028-02-29'));
  assert.equal(new Set(dates).size, 42);
  assert.deepEqual(dates, dateRange(dates[0], dates.at(-1)));
});
test('month navigation crosses years without overflowing short months', () => {
  assert.equal(shiftMonth('2026-01-31', 1), '2026-02-01');
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonth('2026-01-01', -1), '2025-12-01');
});
test('range clicks support reverse selection, same day and restart', () => {
  assert.deepEqual(pickRange('2026-10-16', '', '2026-10-13'), { start: '2026-10-13', end: '2026-10-16' });
  assert.deepEqual(pickRange('2026-10-16', '', '2026-10-16'), { start: '2026-10-16', end: '2026-10-16' });
  assert.deepEqual(pickRange('2026-10-13', '2026-10-16', '2026-10-19'), { start: '2026-10-19', end: '' });
  assert.deepEqual(weekDates('2026-10-18'), dateRange('2026-10-12', '2026-10-18'));
});
