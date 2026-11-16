export const busyStates = new Set(['awaiting_chat', 'queued', 'connecting', 'running', 'waiting', 'validating', 'archiving']);
export const jobLabels = { queued: '等待生成', connecting: '连接 Codex', running: '正在生成', waiting: '需要回应', validating: '核对结果', ready: '待确认', archiving: '正在归档', archived: '已保存到本地日记库', failed: '生成未完成', needs_input: '需要补充资料', interrupted: '任务中断', cancelled: '已取消' };
export { dayInputKey } from './model.mjs';
// Correction repeats the illustration stage; this is a stage count, not a fabricated percentage.
export function generationStep(job) {
  if (!job || job.phase === 'reconnecting' || /Reconnecting/i.test(job.message || '')) return null;
  if (['queued', 'connecting'].includes(job.status)) return 1;
  if (job.status === 'validating') return 4;
  if (job.status !== 'running') return null;
  return ({ preparing: 1, drawing: 2, correcting: 2, composing: 3, reviewing: 4 })[job.phase] || 1;
}
export function generationStatus(job) {
  if (job?.status === 'awaiting_chat') return '等待左侧聊天接手';
  if ((job?.phase === 'reconnecting' || /Reconnecting/i.test(job?.message || '')) && busyStates.has(job.status)) return '连接重试中…';
  if (job?.status === 'queued') return '等待生成…';
  if (job?.status === 'connecting') return '正在连接 Codex…';
  if (job?.status === 'waiting') return '等待你的确认';
  if (job?.status === 'validating') return '正在整理海报…';
  if (job?.status === 'archiving') return '正在保存…';
  if (job?.status === 'running') return ({ drawing: '正在绘制插画…', correcting: '正在修正插画…', composing: '正在合成海报…', reviewing: '正在检查预览…' })[job.phase] || '正在准备素材…';
  if (job?.status === 'failed' && job.failureKind === 'connection') return 'Codex 连接失败，请重试。';
  if (job?.status === 'failed') return job.failureKind === 'quality' || /未通过|检查不合格|画风/.test(job.message || '') ? '预览未通过检查，草稿已保留。' : '生成未完成，草稿已保留。';
  if (job?.status === 'interrupted') return '生成已中断，草稿已保留。';
  if (job?.status === 'cancelled') return '已取消生成，草稿已保留。';
  if (job?.status === 'needs_input') return '需要补充角色资料。';
  return '';
}
export function activeGeneration(jobs, dates) {
  return jobs.find(job => dates.includes(job.date) && busyStates.has(job.status));
}
export async function diaryRequest(url, token, body) {
  const response = await fetch(url, body === undefined ? { cache: 'no-store', signal: AbortSignal.timeout(10000) } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Diary-Token': token }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = Error(data?.error || '未连接本地日记执行器；草稿不受影响。');
    error.status = response.status;
    error.code = data?.code;
    error.storageCode = data?.storageCode;
    error.storagePath = data?.storagePath;
    error.storageOperation = data?.storageOperation;
    throw error;
  }
  return data;
}
