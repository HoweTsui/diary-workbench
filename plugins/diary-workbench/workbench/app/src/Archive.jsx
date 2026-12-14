import { PosterPreview } from './PosterPreview.jsx';
import { dateLabel } from './model.mjs';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { UserIcon } from '@phosphor-icons/react/dist/csr/User';
import { ChatHandoff } from './ChatHandoff.jsx';
import { pendingGenerationJobs } from './generation-handoff.mjs';

export function Archive({ draft, execution, onReview, record, recordLoading }) {
  const job = execution.jobs.find(item => item.date === draft.activeDate && item.status === 'archived');
  if (job?.status !== 'archived' || !job.archive) return <section className="review-empty"><h2>这一天尚未归档</h2><button onClick={onReview}>返回预览</button></section>;
  const roles = job.characters.filter(role => role.requiresApproval && !job.approval?.omittedCharacters?.includes(role.id));
  const remaining = pendingGenerationJobs(draft, execution.jobs);
  return <section className="archive-result">
    <header className="archive-heading"><h2>归档完成</h2><p>{dateLabel(job.date)}的日记</p></header>
    <div className="archive-result-grid">
      {recordLoading ? <p className="muted" role="status">正在读取已归档海报…</p> : <PosterPreview src={record?.date === job.date && record.posterUrl ? record.posterUrl : job.posterUrl} alt={`${dateLabel(job.date)}已归档海报`} label="查看完整海报" />}
      <div className="archive-summary">
        <div className="archive-save-status"><CheckIcon size={20} weight="regular" aria-hidden="true" /><div><h3>{job.archive.mode === 'obsidian' ? '已保存到 Obsidian' : '已保存到本地日记库'}</h3><p>日记与海报已保存，日记本已更新</p></div></div>
        {remaining.length ? <ChatHandoff key={remaining.map(item => item.id).join(',')} jobs={remaining} execution={execution} remaining /> : null}
        <nav className="archive-links" aria-label="已归档日记入口"><a href={job.archive.noteUrl}>查看日记<CaretRightIcon size={16} weight="regular" aria-hidden="true" /></a><a href={job.archive.bookUrl}>查看 3D 日记本<CaretRightIcon size={16} weight="regular" aria-hidden="true" /></a></nav>
        <section className="archive-characters" aria-labelledby="archive-characters-heading"><div className="archive-section-heading"><h3 id="archive-characters-heading">新增角色</h3><span>{roles.length ? `${roles.length} 位` : '无'}</span></div>
          {roles.length ? <ul className="archive-role-list">{roles.map(role => <li key={role.id}><span className="archive-role-avatar">{role.avatarUrl ? <img src={role.avatarUrl} alt={`${role.name}的头像`} width="44" height="44" /> : <UserIcon size={24} weight="regular" aria-label="暂无头像" />}</span><span>{role.name}</span></li>)}</ul> : null}
          {job.archive.graphUrl ? <a className="archive-graph-link" href={job.archive.graphUrl}>查看人物关系图谱<CaretRightIcon size={16} weight="regular" aria-hidden="true" /></a> : null}
        </section>
      </div>
    </div>
  </section>;
}
