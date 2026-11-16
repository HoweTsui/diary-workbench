import test from 'node:test';
import assert from 'node:assert/strict';
import { dayInputKey } from '../src/model.mjs';
import { currentGenerationJobs, pendingGenerationJobs, prepareGenerationHandoff } from '../src/generation-handoff.mjs';

const dates = ['2000-01-19', '2000-01-20'];
function fixture() {
  const draft = { dates, activeDate: dates[1], days: Object.fromEntries(dates.map(date => [date, [{ id: date, text: `fixture ${date}`, photos: [] }]])) };
  const jobs = dates.slice().reverse().map(date => ({ id: date, date, inputKey: dayInputKey(draft, date), status: 'awaiting_chat' }));
  return { draft, jobs };
}

test('copying on the second date reads both submitted tasks and carries independent completion commands', async () => {
  const { draft, jobs } = fixture(), reads = [];
  const result = await prepareGenerationHandoff(pendingGenerationJobs(draft, jobs), async job => {
    reads.push(job.id);
    return { job, prompt: `workspace /fixture/${job.date}\ntake ${job.id}\ncomplete ${job.id} result.json` };
  });
  assert.deepEqual(reads, dates);
  assert.deepEqual(result.jobs.map(job => job.date), dates);
  assert.match(result.prompt, /生成 2 天日记海报预览/);
  for (const date of dates) {
    assert.ok(result.prompt.includes(`workspace /fixture/${date}`));
    assert.ok(result.prompt.includes(`take ${date}`));
    assert.ok(result.prompt.includes(`complete ${date} result.json`));
  }
  assert.match(result.prompt, /逐一核对每个日期的完成状态后再回复/);
});

test('a finished date does not hide the remaining day or trigger its regeneration', async () => {
  const { draft, jobs } = fixture();
  jobs[0].status = 'archived';
  const pending = pendingGenerationJobs(draft, jobs);
  assert.deepEqual(pending.map(job => job.date), [dates[0]]);
  const result = await prepareGenerationHandoff(pending, async job => ({ job, prompt: `only ${job.date}` }));
  assert.match(result.prompt, /生成 1 天/);
  assert.doesNotMatch(result.prompt, /2000-01-20/);
});

test('edits, dates outside the range, running tasks and older attempts never leak into the handoff', () => {
  const { draft, jobs } = fixture();
  jobs.unshift({ ...jobs[0], id: 'latest-ready', status: 'ready' });
  assert.deepEqual(pendingGenerationJobs(draft, jobs).map(job => job.date), [dates[0]]);
  draft.days[dates[0]][0].text = 'later edit';
  assert.deepEqual(pendingGenerationJobs(draft, jobs), []);
  assert.equal(currentGenerationJobs(draft, jobs).length, 1);
  const original = fixture();
  assert.deepEqual(pendingGenerationJobs(original.draft, original.jobs, [dates[1]]).map(job => job.date), [dates[1]]);
  original.jobs[0].status = 'running';
  assert.deepEqual(pendingGenerationJobs(original.draft, original.jobs).map(job => job.date), [dates[0]]);
});

test('a missing or mismatched daily instruction fails the whole copy instead of silently dropping a day', async () => {
  const { jobs } = fixture();
  await assert.rejects(prepareGenerationHandoff(jobs, async job => ({ job, prompt: job.date === dates[0] ? '' : 'valid' })), /2000-01-19/);
  await assert.rejects(prepareGenerationHandoff(jobs, async job => ({ job: { ...job, id: 'wrong' }, prompt: 'valid' })), /生成指令未读取/);
  const result = await prepareGenerationHandoff([...jobs, jobs[0]], async job => ({ job, prompt: 'valid' }));
  assert.equal(result.jobs.length, 2);
});
