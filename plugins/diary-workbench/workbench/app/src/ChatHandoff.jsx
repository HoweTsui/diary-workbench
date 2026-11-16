import { useState } from 'react';
import { dateLabel } from './model.mjs';

export function ChatHandoff({ job, jobs = job ? [job] : [], execution, remaining = false }) {
  const [copied, setCopied] = useState(false), [manual, setManual] = useState(''), [loading, setLoading] = useState(false), [failed, setFailed] = useState(false);
  async function copy() {
    setLoading(true); setFailed(false);
    try {
      const { prompt } = await execution.handoff(jobs);
      try { await navigator.clipboard.writeText(prompt); setCopied(true); }
      catch { setManual(prompt); }
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }
  const dates = jobs.map(item => dateLabel(item.date)).join('、');
  return <div className={`generation-control chat-handoff${remaining ? ' handoff-remaining' : ''}`}>
    <span className="generation-status" role="status">{failed ? '指令未读取，请重试' : copied ? `已复制 ${jobs.length} 天，请到左侧聊天粘贴并发送` : `${dates} · 等待聊天接手`}</span>
    <button className={remaining ? '' : 'primary'} title={dates} disabled={loading} onClick={copy}>{loading ? '正在读取…' : copied ? `再次复制 ${jobs.length} 天指令` : remaining ? `复制剩余 ${jobs.length} 天指令` : `复制 ${jobs.length} 天生成指令`}</button>
    {manual ? <div className="handoff-manual" role="dialog" aria-label="生成指令"><p>复制以下指令，到左侧聊天发送。</p><textarea readOnly value={manual} aria-label="生成指令内容" onFocus={e => e.target.select()} /><button onClick={() => setManual('')}>关闭</button></div> : null}
  </div>;
}
