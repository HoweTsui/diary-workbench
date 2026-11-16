import { dayInputKey } from './model.mjs';

// Use the newest matching attempt per selected date, never an obsolete input
// or an older awaiting task hidden behind a completed attempt.
export function currentGenerationJobs(draft, jobs, dates = [...(draft.dates || []), draft.activeDate]) {
  return [...new Set(dates)].filter(Boolean).sort().flatMap(date => {
    const key = dayInputKey(draft, date);
    const job = jobs.find(item => item.date === date && item.inputKey === key);
    return job ? [job] : [];
  });
}

export function pendingGenerationJobs(draft, jobs, dates) {
  return currentGenerationJobs(draft, jobs, dates).filter(job => job.status === 'awaiting_chat');
}

// Show ready posters for every retained draft, including dates outside the current range.
export function pendingArchiveJobs(draft, jobs, activeDate) {
  return currentGenerationJobs(draft, jobs, Object.keys(draft.days || {}))
    .filter(job => job.date !== activeDate && job.status === 'ready' && job.posterUrl);
}

// The clipboard and the optional native host extension share the exact batch
// contract. Each day keeps its own workspace, result and confirmation boundary.
export async function prepareGenerationHandoff(jobs, readHandoff) {
  const pending = [...new Map(jobs.filter(job => job.status === 'awaiting_chat').map(job => [job.id, job])).values()]
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!pending.length) throw Error('没有等待接手的日期，请刷新任务状态。');
  const handoffs = await Promise.all(pending.map(async job => {
    const handoff = await readHandoff(job);
    if (!handoff?.prompt?.trim() || (handoff.job && handoff.job.id !== job.id)) throw Error(`${job.date}的生成指令未读取，请重试。`);
    return { job: handoff.job || job, prompt: handoff.prompt };
  }));
  const dates = handoffs.map(item => item.job.date);
  const header = `本次生成 ${handoffs.length} 天日记海报预览，日期：${dates.join('、')}。\n以下是同一批次的全部任务。按日期逐一完成，每天独立生成一张海报，并分别在对应工作区写 result.json、执行对应 complete 命令。不要仅完成当前页面或最后一个日期就结束，也不要把不同日期合并成一张海报。逐一核对每个日期的完成状态后再回复；某天若遇到无法继续的错误，明确记录该天状态，并继续其他可完成的日期。全部只交付待确认预览，归档由用户分别确认。`;
  return {
    jobs: handoffs.map(item => item.job),
    prompt: `${header}\n\n${handoffs.map((item, index) => `任务 ${index + 1}/${handoffs.length} · ${item.job.date}\n${item.prompt}`).join('\n\n')}`,
  };
}
