import { useEffect, useMemo, useRef, useState } from 'react';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen';
import { GraphIcon } from '@phosphor-icons/react/dist/csr/Graph';
import { ArrowLeftIcon, ArrowRightIcon, CaretLeftIcon, CheckIcon, ClearDayDialog, DateDialog, DateStrip, EventRow, PlusIcon, Stepper, TrashIcon } from './controls.jsx';
import { blankDraft, clearDayDraft, dayInputKey, dateLabel, dateWorkflowView, hasRecord, moveEvent, newEvent, previewSummary, reconcileArchivedDraft, seedDraft, selectDates, shiftDate, weekDates, workspaceDraft, unchangedHistory } from './model.mjs';
import { localToday } from './activity.mjs';
import { draftSaveMessage, unavailablePhotos } from './photo-bytes.mjs';
import { loadDraft, saveDraft } from './storage.mjs';
import { Review } from './Review.jsx';
import { ReviewActions } from './ReviewActions.jsx';
import { Archive } from './Archive.jsx';
import { HistoryPreview } from './HistoryPreview.jsx';
import { transferPhoto } from './photo-input.mjs';
import { Profile } from './Profile.jsx';
import { libraryLinks, loadCatalog } from './library.mjs';
import { useDiaryJobs } from './useDiaryJobs.jsx';
import { installSiteTools } from './site-tools.mjs';
import { currentGenerationJobs, pendingArchiveJobs } from './generation-handoff.mjs';
import { Welcome } from './Welcome.jsx';
const routeView = () => ['profile', 'review', 'archive'].includes(window.location.hash.slice(1)) ? window.location.hash.slice(1) : 'input';
export function App() {
  const [draft, setDraft] = useState(null), [requestedView, setView] = useState(routeView), [calendar, setCalendar] = useState(false), [saved, setSaved] = useState('正在读取草稿…'), [notice, setNotice] = useState('');
  const [catalog, setCatalog] = useState(null), [catalogLoading, setCatalogLoading] = useState(true), [catalogError, setCatalogError] = useState(false);
  const [record, setRecord] = useState(null), [recordLoading, setRecordLoading] = useState(false), [libraryRevision, setLibraryRevision] = useState(0);
  const [editingDate, setEditingDate] = useState(null);
  const [readingPhotos, setReadingPhotos] = useState(0);
  const [clearDate, setClearDate] = useState(null);
  const [confirmationHost, setConfirmationHost] = useState(null);
  const revision = useRef(0), committedRevision = useRef(-1), pendingEvent = useRef(null), footer = useRef(null);
  const execution = useDiaryJobs(setNotice, job => {
    loadCatalog().then(setCatalog).catch(() => setCatalogError(true));
    setDraft(previous => {
      if (!previous || dayInputKey(previous, job.date) !== job.inputKey) return previous;
      const clearedDates = { ...previous.clearedDates }; delete clearedDates[job.date];
      return { ...previous, clearedDates, importedDates: { ...previous.importedDates, [job.date]: job.inputKey } };
    });
    setLibraryRevision(value => value + 1);
  });
  // An archive route describes the selected day, not the whole generation batch.
  // Resolve content, stepper and footer together, including reloads and week/range navigation.
  const view = dateWorkflowView(requestedView, draft, execution.jobs);
  const recordedDates = useMemo(() => new Set((catalog?.entries || []).filter(entry => !entry.isBlank).map(entry => entry.date)), [catalog]);
  const writingDates = useMemo(() => new Set(Object.keys(draft?.days || {}).filter(date => hasRecord(draft.days[date]) && !unchangedHistory(draft, date))), [draft]);
  useEffect(() => {
    if (!draft || !execution.session || reconcileArchivedDraft(draft, execution.jobs) === draft) return;
    // Current-chat completion and a page reopened after archival use the same
    // exact-input guard as the local confirmation action; later edits survive.
    setDraft(previous => reconcileArchivedDraft(previous, execution.jobs));
    setLibraryRevision(value => value + 1);
    loadCatalog().then(setCatalog).catch(() => setCatalogError(true));
  }, [execution.jobs, Boolean(execution.session), Boolean(draft)]);
  useEffect(() => {
    installSiteTools({
      handoff: async taskId => {
        const job = execution.jobs.find(job => job.id === taskId);
        if (!job) throw Error('此任务不在当前日记库。');
        return execution.handoff(job);
      },
      read: () => ({ view, days: draft ? previewSummary(draft).days.map(day => ({ date: day.date, events: day.events.map(event => ({ text: event.text, photos: event.photos.length, photoNames: event.photos.map(photo => photo.name) })) })) : [], jobs: execution.jobs, archiveTarget: execution.session?.mode || 'not-connected' }),
      generate: async date => {
        if (!draft || !previewSummary(draft).days.some(day => day.date === date)) throw Error('此日期没有填写内容。');
        if (!execution.session?.skillAvailable) throw Error('本地执行器尚未连接。');
        const result = await execution.generate(draft, [date]);
        return { date, status: result.error ? 'not-started' : 'submitted', ...result, message: result.error || '请通过任务状态核对实际结果，尚未归档。' };
      },
    });
  }, [draft, view, execution]);
  useEffect(() => {
    const update = () => { setView(routeView()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([loadDraft(), loadCatalog(controller.signal), fetch('/api/diary/session', { signal: controller.signal }).then(r => r.ok ? r.json() : null).catch(() => null)])
      .then(([savedDraft, value, session]) => {
        setCatalog(value); setCatalogLoading(false);
        // Old test drafts remain backed up, not silently promoted into the Wiki.
        let next = value.workspace ? workspaceDraft(savedDraft, value.workspace.id, localToday()) : savedDraft?.version === 1 ? savedDraft : seedDraft();
        const requested = new URLSearchParams(window.location.search).get('date');
        if (session?.bootId && !requested) {
          let previousBoot;
          try { previousBoot = sessionStorage.getItem('diary-workbench-boot'); sessionStorage.setItem('diary-workbench-boot', session.bootId); } catch {}
          if (previousBoot !== session.bootId) {
            const today = localToday();
            next = { ...selectDates(next, next.dates.includes(today) ? next.dates : [...next.dates, today].sort()), activeDate: today };
            setView('input');
            if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }
        if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(Date.parse(requested))) next = { ...selectDates(next, next.dates.includes(requested) ? next.dates : [...next.dates, requested].sort()), activeDate: requested };
        setDraft(next);
      })
      .catch(error => { if (error.name !== 'AbortError') { setCatalogError(true); setCatalogLoading(false); loadDraft().then(value => setDraft(value?.version === 1 ? value : blankDraft(localToday()))).catch(() => setNotice('本机草稿暂时无法读取，请保留页面并重试；没有覆盖旧草稿。')); setNotice('日记库暂时无法读取，请检查本地连接；草稿不会删除。'); } });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!execution.session || !catalogError) return;
    const controller = new AbortController();
    let alive = true, timer;
    const retry = async () => {
      try {
        const value = await loadCatalog(controller.signal);
        if (!alive) return;
        setCatalog(value); setCatalogError(false); setCatalogLoading(false);
        setNotice(previous => previous === '日记库暂时无法读取，请检查本地连接；草稿不会删除。' ? '' : previous);
      } catch (error) {
        if (alive && error.name !== 'AbortError') timer = setTimeout(retry, 4000);
      }
    };
    retry();
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [Boolean(execution.session), catalogError]);
  useEffect(() => {
    if (!draft || !catalog?.workspace || !execution.session) return;
    const date = draft.activeDate, controller = new AbortController();
    setRecordLoading(true);
    fetch(`/api/diary/records/${date}`, { signal: controller.signal, cache: 'no-store' }).then(response => { if (!response.ok) throw Error('当天日记读取失败'); return response.json(); }).then(value => {
      setRecord(value); setRecordLoading(false);
      if (value.exists && value.events.length) setDraft(previous => {
        if (previous.activeDate !== date || previous.clearedDates?.[date] || (hasRecord(previous.days[date]) && !unchangedHistory(previous, date))) return previous;
        const next = { ...previous, days: { ...previous.days, [date]: value.events } };
        return { ...next, importedDates: { ...next.importedDates, [date]: dayInputKey(next, date) } };
      });
    }).catch(error => { if (error.name !== 'AbortError') { setRecordLoading(false); setNotice('当天记录暂时无法读取，请重试；未改动原文件。'); } });
    return () => controller.abort();
  }, [draft?.activeDate, catalog?.workspace?.id, libraryRevision, Boolean(execution.session)]);
  useEffect(() => {
    if (!draft) return;
    const current = ++revision.current; setSaved('正在保存…');
    const timer = setTimeout(() => persistDraft(draft, current), 250);
    const flush = () => { if (document.visibilityState === 'hidden') persistDraft(draft, current); };
    const warn = event => {
      if (readingPhotos || committedRevision.current < revision.current) { event.preventDefault(); event.returnValue = ''; }
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('beforeunload', warn);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', flush); window.removeEventListener('beforeunload', warn); };
  }, [draft, readingPhotos]);
  useEffect(() => {
    if (!footer.current) return;
    const update = () => document.documentElement.style.setProperty('--footer-height', `${Math.ceil(footer.current.getBoundingClientRect().height)}px`);
    const observer = new ResizeObserver(update);
    observer.observe(footer.current); update();
    return () => { observer.disconnect(); document.documentElement.style.removeProperty('--footer-height'); };
  }, [view, Boolean(draft)]);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(timer); } }, [notice]);
  useEffect(() => {
    if (!pendingEvent.current) return;
    const field = document.getElementById(`event-${pendingEvent.current}`);
    if (field) { pendingEvent.current = null; field.focus({ preventScroll: true }); field.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  }, [draft]);
  if (!draft) return <main className="workbench"><p className="muted">正在读取草稿…</p></main>;
  const events = draft.days[draft.activeDate] || [];
  const dates = weekDates(draft.activeDate), preview = previewSummary(draft);
  const weekJobs = new Map(currentGenerationJobs(draft, execution.jobs, dates).map(job => [job.date, job]));
  function openDate(date) {
    chooseDate(date);
    const job = weekJobs.get(date);
    if (view === 'input' && job?.status === 'ready' && job.posterUrl) navigate('review');
  }
  const pendingArchives = pendingArchiveJobs(draft, execution.jobs, draft.activeDate);
  const readOnlyHistory = view === 'input' && recordedDates.has(draft.activeDate) && editingDate !== draft.activeDate;
  function beginEdit(date) { chooseDate(date); setEditingDate(date); navigate('input'); }
  function navigate(next) { if (next === 'profile') setEditingDate(null); setView(next); window.location.hash = next === 'input' ? '' : next; window.scrollTo(0, 0); }
  function chooseDate(date) { setEditingDate(null); setDraft(previous => ({ ...selectDates(previous, previous.dates.includes(date) ? previous.dates : [...previous.dates, date].sort()), activeDate: date })); }
  function updateEvents(change) { if (readOnlyHistory) return; const date = draft.activeDate; setDraft(previous => ({ ...previous, days: { ...previous.days, [date]: change(previous.days[date] || []) } })); }
  function addEvent() { const event = newEvent(); pendingEvent.current = event.id; updateEvents(rows => [...rows, event]); }
  function confirmClear() {
    if (!clearDate || readOnlyHistory || draft.activeDate !== clearDate) { setClearDate(null); return; }
    setDraft(previous => clearDayDraft(previous, clearDate));
    setNotice(`已清空${dateLabel(clearDate)}的记录。`); setClearDate(null);
  }
  function shiftDates(direction) {
    setEditingDate(null);
    setDraft(previous => { const date = shiftDate(previous.activeDate, direction * 7); return { ...selectDates(previous, weekDates(date)), activeDate: date }; });
  }
  async function persistDraft(value = draft, current = revision.current) {
    try {
      const snapshot = await saveDraft(value);
      committedRevision.current = Math.max(committedRevision.current, current);
      if (revision.current === current) {
        const missing = unavailablePhotos(snapshot);
        setSaved(missing.length ? `正文已保存 · ${missing.length} 张图片待恢复` : '草稿已保存');
        // Migrate legacy picker-backed files once; keep every event and photo slot.
        const photos = Object.values(value.days).flatMap(rows => rows.flatMap(row => row.photos));
        if (!photos.some(photo => photo.photoProcessing) && photos.some(photo => photo.file)) setDraft(snapshot.draft);
      }
      return unavailablePhotos(snapshot, value.dates).length === 0;
    } catch (error) {
      if (revision.current === current) { setSaved('保存失败'); setNotice(draftSaveMessage(error)); }
      return false;
    }
  }
  async function openReview() {
    if (readingPhotos) { setNotice('图片正在处理，请稍候。'); return; }
    if (!preview.dayCount && !recordedDates.has(draft.activeDate)) { setNotice('先记录一件事或添加一张图片。'); return; }
    if (!await persistDraft()) { setNotice('正文已保留，请恢复不可读取的图片后再进入预览。'); return; }
    navigate('review');
  }

  async function openLibrary(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const href = event.currentTarget.href;
    try { if (await persistDraft()) window.location.assign(href); }
    catch { setSaved('保存失败'); setNotice('未能保存最新草稿，暂未离开工作台，请重试。'); }
  }
  return <>{view === 'profile' ? <Profile draft={draft} catalog={catalog} loading={catalogLoading} error={catalogError} onOpenLibrary={openLibrary} onBack={() => navigate('input')} onEditDate={beginEdit} /> : <><main className="workbench">{view === 'review' || view === 'archive' ? <nav className="review-navigation" aria-label="返回上一步"><button onClick={() => view === 'archive' ? navigate('review') : beginEdit(draft.activeDate)}><CaretLeftIcon size={18} />{view === 'archive' ? '返回预览' : '返回编辑'}</button></nav> : null}<header className="app-header"><h1>日记工作台</h1><div className="header-right"><Stepper step={view === 'archive' ? 2 : view === 'input' && !readOnlyHistory ? 0 : 1} /><button className="profile-button" aria-label="个人资料" title="个人资料" onClick={() => navigate('profile')}><ProfileAvatar catalog={catalog} /></button></div></header>
    <DateStrip dates={dates} days={draft.days} recordedDates={recordedDates} writingDates={writingDates} jobs={weekJobs} activeDate={draft.activeDate} onSelect={openDate} onEdit={() => setCalendar(true)} onShift={shiftDates}>
      <Welcome catalog={catalog} session={execution.session} connectionError={execution.connectionError} reconnect={execution.reconnect} />
    </DateStrip>
    {(view === 'review' || view === 'archive') && pendingArchives.length ? <aside className="pending-archives" aria-label="其他待确认的海报"><span>还有 {pendingArchives.length} 天待确认归档</span>{pendingArchives.map(job => <button key={job.id} onClick={() => { chooseDate(job.date); navigate('review'); }}>{dateLabel(job.date)}</button>)}</aside> : null}
    {view === 'archive' ? <Archive draft={draft} execution={execution} record={record?.date === draft.activeDate ? record : null} recordLoading={recordLoading} onReview={() => navigate('review')} /> : readOnlyHistory ? <HistoryPreview date={draft.activeDate} record={record?.date === draft.activeDate ? record : null} loading={recordLoading} onEdit={() => beginEdit(draft.activeDate)} draftEvents={!unchangedHistory(draft, draft.activeDate) && hasRecord(draft.days[draft.activeDate])} /> : view === 'input' ? <section className="editor" aria-label={`${dateLabel(draft.activeDate)}的记录`}><div className="editor-heading"><div className="editor-heading-title"><h2>{dateLabel(draft.activeDate)}的记录</h2><p>一件事写一次，图片可选。</p></div><div className="editor-heading-actions">{recordedDates.has(draft.activeDate) ? <button onClick={() => setEditingDate(null)}>返回预览</button> : null}<button className="clear-day-button" disabled={recordLoading} onClick={() => setClearDate(draft.activeDate)}><TrashIcon size={16} />清空</button></div></div>{recordLoading ? <p className="muted" role="status">正在读取当天记录…</p> : null}<div className="events">{events.map((event, index) => <EventRow key={event.id} event={event} index={index} total={events.length} onUploadPending={delta => setReadingPhotos(count => Math.max(0, count + delta))} onPhotoChange={(photoId, change) => updateEvents(rows => rows.map(row => row.photos.some(photo => photo.id === photoId) ? { ...row, photos: row.photos.map(photo => photo.id === photoId ? change(photo) : photo) } : row))} onError={setNotice} onTransferPhoto={(sourceId, photoId) => updateEvents(rows => transferPhoto(rows, sourceId, photoId, event.id))} onChange={changed => updateEvents(rows => rows.map(row => row.id === event.id ? typeof changed === 'function' ? changed(row) : changed : row))} onMove={offset => updateEvents(rows => moveEvent(rows, index, offset))} onDelete={() => updateEvents(rows => rows.length === 1 ? [newEvent()] : rows.filter(row => row.id !== event.id))} />)}</div></section> : <Review draft={draft} execution={execution} catalog={catalog} catalogLoading={catalogLoading || recordLoading} record={record?.date === draft.activeDate ? record : null} onEdit={beginEdit} />}
  </main><footer ref={footer} className={`footer${view === 'input' && !readOnlyHistory ? ' has-add-event' : ''}`}><div className="footer-content"><div ref={setConfirmationHost} className="footer-confirmation" />{view === 'input' && !readOnlyHistory ? <div className="add-event-bar"><button className="add-event" onClick={addEvent}><PlusIcon size={21} />添加事件</button></div> : null}<div className="footer-inner"><nav className="workspace-links" aria-label="日记资料入口"><a href={libraryLinks.book} onClick={openLibrary}><BookOpenIcon size={17} />3D 日记本</a><a href={libraryLinks.graph} onClick={openLibrary}><GraphIcon size={17} />人物关系图谱</a></nav><div className="footer-controls"><span className="save-status" role="status"><span><CheckIcon size={19} /></span>{readingPhotos > 0 ? `正在处理 ${readingPhotos} 张图片…` : saved}</span>{saved !== '草稿已保存' && saved !== '正在保存…' && saved !== '正在读取草稿…' ? <button onClick={() => persistDraft()}>重试保存</button> : null}{view === 'archive' ? <button className="primary" onClick={() => navigate('input')}>继续写日记<ArrowRightIcon size={20} /></button> : readOnlyHistory ? <button className="primary" disabled={recordLoading || record?.date !== draft.activeDate} onClick={() => beginEdit(draft.activeDate)}>编辑日记<ArrowRightIcon size={20} /></button> : view === 'input' ? <button className="primary preview-button" onClick={openReview} disabled={readingPhotos > 0 || (!preview.dayCount && !recordedDates.has(draft.activeDate))} title={preview.days.map(day => `${dateLabel(day.date)}：${day.events.length} 件事`).join('；')}>{preview.label}<ArrowRightIcon size={20} /></button> : <div className="footer-actions"><ReviewActions draft={draft} preview={preview} execution={execution} catalogError={catalogError} confirmationHost={confirmationHost} onArchived={() => navigate('archive')} /></div>}</div></div></div></footer></>}
    {notice ? <div className="toast" role="status">{notice}</div> : null}{calendar ? <DateDialog activeDate={draft.activeDate} onClose={() => setCalendar(false)} onApply={dates => { setEditingDate(null); setDraft(previous => ({ ...selectDates(previous, dates), activeDate: dates[0] })); setCalendar(false); }} /> : null}
    {clearDate ? <ClearDayDialog date={clearDate} onClose={() => setClearDate(null)} onConfirm={confirmClear} /> : null}
  </>;
}
