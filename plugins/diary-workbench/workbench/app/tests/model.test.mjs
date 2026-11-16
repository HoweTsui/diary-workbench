import test from 'node:test';
import assert from 'node:assert/strict';
import { dayInputKey, reconcileArchivedDraft } from '../src/model.mjs';
import { dateRange, moveEvent, photoCount, previewSummary, reviewDay, reviewDays, selectDates, weekDates } from '../src/model.mjs';
test('inclusive dates across month boundaries', () => assert.deepEqual(dateRange('2026-09-29', '2026-10-01'), ['2026-09-29', '2026-09-30', '2026-10-01']));
test('single day and reversed range', () => { assert.deepEqual(dateRange('2026-10-01'), ['2026-10-01']); assert.throws(() => dateRange('2026-10-01', '2026-09-29')); });
test('date selection retains previous days', () => { const events = [{ id: 'one', text: '保留我', photos: [] }]; const draft = { days: { '2026-09-29': events }, dates: ['2026-09-29'], activeDate: '2026-09-29' }; const result = selectDates(draft, ['2026-10-01']); assert.equal(result.days['2026-09-29'], events); assert.equal(result.activeDate, '2026-10-01'); });
test('sorting preserves event contents', () => { const events = [{ id: 'a' }, { id: 'b' }]; assert.deepEqual(moveEvent(events, 0, 1), [events[1], events[0]]); assert.deepEqual(events, [{ id: 'a' }, { id: 'b' }]); });
test('review retains all 15 events and photos', () => { const events = Array.from({ length: 15 }, (_, n) => ({ id: String(n), text: `事件 ${n}`, photos: [{ id: String(n) }] })); const days = reviewDays({ dates: ['2026-09-29'], days: { '2026-09-29': events } }); assert.equal(days[0].events.length, 15); assert.equal(photoCount(days[0].events), 15); });
test('photo-only and text-only are retained', () => { const events = [{ id: 'a', text: '', photos: [{}] }, { id: 'b', text: '无图', photos: [] }, { id: 'c', text: '  ', photos: [] }]; assert.equal(reviewDays({ dates: ['2026-10-01'], days: { '2026-10-01': events } })[0].events.length, 2); });
test('long text is not truncated', () => { const text = '完整内容'.repeat(1000); assert.equal(reviewDays({ dates: ['2026-10-01'], days: { '2026-10-01': [{ id: 'a', text, photos: [] }] } })[0].events[0].text, text); });
test('one, two and four events remain one day and update the preview label', () => {
  for (const count of [1, 2, 4]) {
    const summary = previewSummary({ dates: ['2026-09-29', '2026-09-30', '2026-10-01'], days: { '2026-09-29': Array.from({ length: count }, (_, n) => ({ text: `事件${n}`, photos: [] })), '2026-09-30': [{ text: ' ', photos: [] }] } });
    assert.equal(summary.dayCount, 1); assert.equal(summary.eventCount, count); assert.equal(summary.label, `预览 1 天 · ${count} 件事`);
  }
});
test('multi-day preview matches its visible records and ignores blank placeholders', () => {
  const draft = { dates: ['2026-09-29', '2026-09-30', '2026-10-01'], days: { '2026-09-29': [{ text: '文字', photos: [] }, { text: '', photos: [] }], '2026-09-30': [{ text: '', photos: [{}] }, { text: '另一件事', photos: [] }] } };
  const summary = previewSummary(draft);
  assert.equal(summary.label, '预览 2 天 · 3 件事'); assert.equal(summary.days.length, 2);
  draft.days['2026-09-30'].pop(); assert.equal(previewSummary(draft).label, '预览 2 天 · 2 件事');
  draft.days['2026-09-29'][0].text = ''; assert.equal(previewSummary(draft).label, '预览 1 天 · 1 件事');
  draft.days['2026-09-30'][0].photos = []; assert.equal(previewSummary(draft).label, '预览日记');
});
test('review switches to the active date without changing multi-day generation inputs', () => {
  const first = { id: 'first', text: '第一天', photos: [] }, second = { id: 'second', text: '第二天', photos: [{}] };
  const draft = { dates: ['2026-09-29', '2026-10-03'], activeDate: '2026-09-29', days: { '2026-09-29': [first], '2026-10-03': [second] } };
  assert.deepEqual(reviewDay(draft), { date: '2026-09-29', events: [first] });
  const switched = { ...draft, activeDate: '2026-10-03' };
  assert.deepEqual(reviewDay(switched), { date: '2026-10-03', events: [second] });
  assert.equal(previewSummary(switched).dayCount, 2);
  assert.deepEqual(draft.days['2026-09-29'], [first]);
});
test('blank dates and other weeks return an empty review without discarding old records', () => {
  const saved = [{ id: 'saved', text: '保留旧记录', photos: [] }];
  const draft = { dates: ['2026-09-29'], activeDate: '2026-09-29', days: { '2026-09-29': saved } };
  const shifted = { ...selectDates(draft, weekDates('2026-10-10')), activeDate: '2026-10-10' };
  assert.deepEqual(reviewDay(shifted), { date: '2026-10-10', events: [] });
  assert.deepEqual(reviewDay(shifted, '2026-10-12'), { date: '2026-10-12', events: [] });
  assert.equal(previewSummary(shifted).dayCount, 0);
  assert.equal(shifted.days['2026-09-29'], saved);
});

test('an archive observed from the current chat clears writing badges without changing any text, bytes or photo ordering', () => {
  const date = '2000-01-01';
  const events = [{ id: 'event', text: 'exact original', photos: [{ id: 'second', bytes: new Uint8Array([2]) }, { id: 'first', bytes: new Uint8Array([1]) }] }];
  const draft = { dates: [date], activeDate: date, days: { [date]: events }, importedDates: {} };
  const job = { date, inputKey: dayInputKey(draft, date), status: 'archived' };
  assert.equal(reconcileArchivedDraft(null, [job]), null);
  const result = reconcileArchivedDraft(draft, [job]);
  assert.equal(result.days, draft.days);
  assert.equal(result.days[date], events);
  assert.equal(result.importedDates[date], job.inputKey);
  assert.equal(previewSummary(result).dayCount, 0);
  assert.equal(reconcileArchivedDraft(result, [job]), result);
  const edited = { ...draft, days: { [date]: [{ ...events[0], text: 'later unsaved change' }] } };
  assert.equal(reconcileArchivedDraft(edited, [job]), edited);
  assert.equal(reconcileArchivedDraft(draft, [{ ...job, status: 'ready' }]), draft);
});
