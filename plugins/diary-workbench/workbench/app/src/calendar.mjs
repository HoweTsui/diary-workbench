import { shiftDate, weekDates } from './model.mjs';

export function monthDays(month) {
  const first = `${month.slice(0, 7)}-01`;
  const start = weekDates(first)[0];
  return Array.from({ length: 42 }, (_, index) => shiftDate(start, index));
}
export function shiftMonth(date, offset) {
  const value = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + offset);
  return value.toISOString().slice(0, 10);
}
export function pickRange(start, end, date) {
  if (!start || end) return { start: date, end: '' };
  return date < start ? { start: date, end: start } : { start, end: date };
}
