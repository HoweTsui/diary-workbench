import { useId, useState } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { activeGeneration, generationStatus, generationStep, dayInputKey } from './jobs.mjs';
import { ChatHandoff } from './ChatHandoff.jsx';
import { currentGenerationJobs, pendingGenerationJobs } from './generation-handoff.mjs';

export function GeneratePreviewButton({ draft, preview, execution, catalogError }) {
  const descriptionId = useId(), [tooltipDismissed, dismissTooltip] = useState(false);
  const dates = preview.days.map(day => day.date);
  const scope = [...dates, draft.activeDate];
  const current = currentGenerationJobs(draft, execution.jobs, scope);
  const active = activeGeneration(current, scope);
  const pending = pendingGenerationJobs(draft, execution.jobs, scope);
  const busy = execution.submitting || Boolean(active);
  const retry = !busy && execution.jobs.find(job => job.date === draft.activeDate && job.inputKey === dayInputKey(draft, draft.activeDate) && ['failed', 'interrupted', 'cancelled'].includes(job.status));
  if (!execution.session) return <div className="generation-control"><span className="generation-status" role="status">{execution.loading ? '正在连接工作台' : '恢复连接后即可继续生成'}</span><button className="primary" disabled={execution.loading} aria-busy={execution.loading} onClick={execution.reconnect}>{execution.loading ? '正在连接…' : '重新连接'}{!execution.loading ? <ArrowRightIcon size={18} /> : null}</button></div>;
  if (active?.status === 'awaiting_chat') return <ChatHandoff key={pending.map(job => job.id).join(',')} jobs={pending} execution={execution} />;
  const status = generationStatus(active), reconnecting = status === '连接重试中…';
  const label = busy ? active?.status === 'waiting' ? '等待你的确认' : reconnecting ? status : '生成预览' : retry ? '继续生成' : preview.dayCount ? `生成 ${preview.dayCount} 天海报预览` : '生成海报预览';
  const detail = execution.submitting ? '正在提交日记' : active ? `${active.date.slice(5).replace('-', '/')} · ${status}` : '';
  const step = execution.submitting ? 1 : generationStep(active);
  const needsAttention = active?.status === 'waiting' || reconnecting;
  const disabled = (!retry && !preview.dayCount) || !execution.session?.skillAvailable || Boolean(catalogError);
  return <div className="generation-control">
    {busy ? <span className={needsAttention ? 'generation-status' : 'sr-only'} role="status">{detail}</span> : null}
    {retry ? <span className="generation-status" role="status">{generationStatus(retry)}</span> : null}
    <div className="generation-button-wrap" onPointerEnter={() => dismissTooltip(false)} onKeyDown={event => { if (event.key === 'Escape') dismissTooltip(true); }}>
      <button className="primary" aria-busy={busy} aria-disabled={busy || undefined} aria-describedby={busy ? descriptionId : undefined} disabled={!busy && disabled} onFocus={() => dismissTooltip(false)} onClick={() => { if (!busy && !disabled) return retry ? execution.action(retry, 'retry', { inputKey: retry.inputKey }) : execution.generate(draft, dates); }}>
        {busy ? <span className="generation-spinner" aria-hidden="true" /> : null}<span>{label}</span>{busy && step ? <span className="generation-step" aria-label={`第 ${step} 步，共 4 步`}>{step}<span aria-hidden="true">/</span>4</span> : null}{!busy ? <ArrowRightIcon size={18} /> : null}
      </button>
      {busy ? <span id={descriptionId} role="tooltip" className="generation-tooltip" data-dismissed={tooltipDismissed}>{detail}</span> : null}
    </div>
  </div>;
}
