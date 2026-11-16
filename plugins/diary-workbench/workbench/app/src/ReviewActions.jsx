import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { dateLabel, dayInputKey } from './model.mjs';
import { GeneratePreviewButton } from './GeneratePreviewButton.jsx';
import { ChatHandoff } from './ChatHandoff.jsx';
import { pendingGenerationJobs } from './generation-handoff.mjs';

export function currentReviewJob(draft, jobs) {
  return jobs.find(job => job.date === draft.activeDate && job.inputKey === dayInputKey(draft, draft.activeDate));
}

export function ReadyActions({ job, execution, onArchived, confirmationHost }) {
  const [approved, setApproved] = useState([]);
  const [relations, setRelations] = useState({});
  const [choices, setChoices] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const roles = job.characters.filter(character => character.requiresApproval || character.requiresRelationship);
  const pending = roles.some(c => (c.canExclude && !choices[c.id]) || (choices[c.id] !== 'exclude' && ((c.requiresApproval && !approved.includes(c.id)) || (c.requiresRelationship && !relations[c.id]?.trim()))));
  const busy = saving || job.status === 'archiving';
  const archived = job.status === 'archived';
  async function confirm() {
    if (archived) return onArchived();
    setSaving(true); setError('');
    try {
      const omittedCharacters = roles.filter(c => choices[c.id] === 'exclude').map(c => c.id);
      const relationships = roles.filter(c => c.requiresRelationship && !omittedCharacters.includes(c.id)).map(c => ({ id: c.id, status: relations[c.id]?.trim() === '暂不确定' ? 'unknown' : 'confirmed', label: relations[c.id]?.trim() === '暂不确定' ? '' : relations[c.id]?.trim() }));
      const result = await execution.action(job, 'confirm', { inputKey: job.inputKey, approvedCharacters: approved, relationships, omittedCharacters });
      if (result?.status === 'archived') onArchived();
      else setError('保存未完成，请重试。');
    } catch (failure) { setError(failure.message || '保存未完成，请重试。'); } finally { setSaving(false); }
  }
  return <>
    {!archived && roles.length && confirmationHost ? createPortal(<fieldset className="identity-confirmation"><legend>确认本次角色与关系</legend><div className="identity-names">{roles.map(character => <div className="identity-review-row" key={character.id}>
      {character.avatarUrl ? <img src={character.avatarUrl} alt={`${character.name}的独立头像`} width="64" height="64" style={{ objectFit: 'contain', objectPosition: 'center' }} /> : null}
      <div>{character.canExclude ? <><span className="identity-name">{character.name}</span><div role="group" aria-label={`${character.name}是否加入人物图谱`}>
        <label><input type="radio" name={`include-${character.id}`} disabled={busy} checked={choices[character.id] === 'include'} onChange={() => { setChoices(previous => ({ ...previous, [character.id]: 'include' })); setApproved(previous => previous.includes(character.id) ? previous : [...previous, character.id]); }} /> 加入人物图谱</label>{'　'}
        <label><input type="radio" name={`include-${character.id}`} disabled={busy} checked={choices[character.id] === 'exclude'} onChange={() => { setChoices(previous => ({ ...previous, [character.id]: 'exclude' })); setApproved(previous => previous.filter(id => id !== character.id)); }} /> 不加入</label>
      </div></> : character.requiresApproval ? <label className="identity-name"><input type="checkbox" disabled={busy} checked={approved.includes(character.id)} onChange={event => setApproved(previous => event.target.checked ? [...previous, character.id] : previous.filter(id => id !== character.id))} />{character.name}{character.id === job.protagonistId ? '（日记主角）' : ''}</label> : <span>{character.name}</span>}
      {character.requiresRelationship && choices[character.id] !== 'exclude' && (!character.canExclude || choices[character.id] === 'include') ? <label className="relationship-input">与主角的关系<input type="text" aria-label={`${character.name}与主角的关系`} placeholder="填写关系，或填“暂不确定”" maxLength={40} value={relations[character.id] || ''} disabled={busy} onChange={event => setRelations(previous => ({ ...previous, [character.id]: event.target.value }))} /></label> : null}</div>
    </div>)}</div><small>不加入的人物仍保留在日记和海报中，不会加入人物图谱；暂不确定的关系不自动连线。</small></fieldset>, confirmationHost) : null}
    <div className="generation-control">{error ? <span role="alert">{error}</span> : null}<button className="primary" disabled={busy || (!archived && pending)} aria-busy={busy} onClick={confirm}>{busy ? '正在归档…' : archived ? `查看${dateLabel(job.date)}归档` : `确认并归档 ${dateLabel(job.date)}`}{!busy ? <ArrowRightIcon size={18} /> : null}</button></div>
  </>;
}

export function ReviewActions({ draft, preview, execution, catalogError, onArchived, confirmationHost }) {
  const job = currentReviewJob(draft, execution.jobs);
  if (job?.posterUrl && ['ready', 'archiving', 'archived'].includes(job.status)) {
    const remaining = pendingGenerationJobs(draft, execution.jobs);
    return <>{remaining.length ? <ChatHandoff key={remaining.map(item => item.id).join(',')} jobs={remaining} execution={execution} remaining /> : null}<ReadyActions key={job.id} job={job} execution={execution} onArchived={onArchived} confirmationHost={confirmationHost} /></>;
  }
  return <GeneratePreviewButton draft={draft} preview={preview} execution={execution} catalogError={catalogError} />;
}
