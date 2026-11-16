import test from 'node:test';
import assert from 'node:assert/strict';
import { dateWorkflowView, dayInputKey } from '../src/model.mjs';

test('switching away from an archived day restores the other day confirmation preview', () => {
  const draft = { activeDate: '2000-01-19', days: {
    '2000-01-19': [{ id: 'one', text: 'fixture one', photos: [] }],
    '2000-01-20': [{ id: 'two', text: 'fixture two', photos: [] }],
  } };
  const jobs = [
    { date: '2000-01-19', status: 'archived', archive: { noteUrl: '/one' }, inputKey: dayInputKey(draft, '2000-01-19') },
    { date: '2000-01-20', status: 'ready', inputKey: dayInputKey(draft, '2000-01-20') },
  ];
  assert.equal(dateWorkflowView('archive', draft, jobs), 'archive');
  draft.activeDate = '2000-01-20';
  assert.equal(dateWorkflowView('archive', draft, jobs), 'review');
  assert.equal(jobs[1].status, 'ready');
  jobs[1] = { ...jobs[1], status: 'archived', archive: { noteUrl: '/two' } };
  assert.equal(dateWorkflowView('archive', draft, jobs), 'archive');
  assert.equal(dateWorkflowView('review', draft, jobs), 'review');
  draft.days[draft.activeDate][0].text = 'edited';
  const newPreview = { date: draft.activeDate, status: 'ready', inputKey: dayInputKey(draft, draft.activeDate) };
  assert.equal(dateWorkflowView('archive', draft, [...jobs, newPreview]), 'review');
  assert.equal(dateWorkflowView('archive', draft, []), 'review');
});
