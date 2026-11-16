import { useEffect, useRef, useState } from 'react';

export function Welcome({ catalog, session, connectionError, reconnect }) {
  const [choice, setChoice] = useState('');
  const toolbar = useRef(null);
  useEffect(() => {
    const close = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && toolbar.current?.contains(event.target)) return;
      toolbar.current?.querySelectorAll('details[open]').forEach(menu => {
        menu.open = false;
        if (event.type === 'keydown') menu.querySelector('summary')?.focus();
      });
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  const firstUse = catalog && !catalog.characters?.length;
  const [copied, setCopied] = useState(false);
  const prompts = {
    description: '我想用文字创建日记主角，请先问我昵称和两三项外貌特征，不需要真人照片。',
    photo: '我想用照片创建日记主角，请先说明照片保存位置、生成时发给谁，再让我选择参考照片。',
    fictional: '我想使用虚构的日记主角，请问我偏好的形象，先给我角色草稿确认。',
  };
  async function copy() { try { await navigator.clipboard.writeText(prompts[choice]); setCopied(true); } catch { setCopied(false); } }
  return <section ref={toolbar} className="welcome-panel" aria-label="使用与数据说明">
    {firstUse ? <details className="welcome-menu" name="diary-help"><summary>设置我的主角</summary><div className="welcome-popover"><h2>欢迎，来记录你的小日子。</h2><p>先选一个代表你的主角。可用花名或简称，照片自愿。</p>
      <div className="welcome-options">{[['description', '文字描述'], ['photo', '参考照片'], ['fictional', '虚构角色']].map(([id, label]) => <button key={id} aria-pressed={choice === id} onClick={() => { setChoice(id); setCopied(false); }}>{label}</button>)}</div>
      {choice ? <div><p>{prompts[choice]}</p><button onClick={copy}>{copied ? '已复制，发送到当前聊天' : '复制到当前聊天'}</button><p className="muted">发送后开始创建角色；日常直接填写即可。</p></div> : null}<p className="muted">推荐 Codex＋ImageGen。缺少生图能力时可继续填写，草稿保留。</p></div></details> : null}
    <details className="welcome-menu welcome-privacy" name="diary-help"><summary>数据与隐私</summary><div className="welcome-popover privacy-popover">
      <h2>你的日记，存在哪里？</h2>
      <dl className="privacy-stages">
        <div><dt>填写</dt><dd>草稿、照片存于<strong>当前浏览器</strong>。<br /><span className="muted">清除浏览器数据可能丢失未归档草稿。</span></dd></div>
        <div><dt>生成</dt><dd>资料先存<strong>本机任务目录</strong>，再交给<strong>当前聊天与生图服务</strong>处理。</dd></div>
        <div><dt>归档</dt><dd>确认后保存<strong>正文、照片与海报文件</strong>，更新日记本和已确认的人物关系。</dd></div>
      </dl>
      <p className="privacy-control"><strong>不想用照片？</strong>提交前可移除，改用文字描述。</p>
      <details className="privacy-more"><summary>保存位置与清理方式</summary>
        <div className="privacy-location" aria-live="polite"><strong>归档目录</strong>{session ? <p><span className="privacy-path">{session.workspace?.diaryRoot || (session.dataRoot ? `${session.dataRoot}/library` : '未能获取保存位置')}</span>可查看或备份此目录。</p> : connectionError ? <><p>暂时无法连接本机工作台，尚未读取保存位置。</p><p className="privacy-start-hint">请对 Codex 说：<strong>“启动我的个人日记工作台”</strong></p><button type="button" onClick={reconnect}>重新连接</button></> : <p>正在连接本机工作台，读取保存位置…</p>}</div>
        <p><strong>角色参考</strong>：优先复用已确认的卡通角色卡；生成器也可读取本次任务中的原始资料。</p>
        <p><strong>图片保存</strong>：新上传图片经高质量压缩，日记展示和生成共用一个版本；处理失败会保留输入图片。旧照片和备份不变，移除当前照片不会清除已提交的副本。</p>
        <p><strong>清理本机文件</strong>：在聊天中指定日期和类型（参考照片／任务副本／备份），先列出范围，再由你确认删除。</p>
        <p><strong>聊天与云端</strong>：保留政策以所用平台设置为准；云端副本需在对应平台管理。连接的笔记软件也可能自行同步归档文件。</p>
      </details>
    </div></details>
  </section>;
}
