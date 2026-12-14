import { useEffect, useRef, useState } from 'react';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp';
import { ArrowLineUpIcon } from '@phosphor-icons/react/dist/csr/ArrowLineUp';
import { ArrowLineDownIcon } from '@phosphor-icons/react/dist/csr/ArrowLineDown';
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown';
import { CalendarBlankIcon } from '@phosphor-icons/react/dist/csr/CalendarBlank';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { dateLabel, dateRange, hasRecord, id, shiftDate, weekday, weekDates } from './model.mjs';
import { clipboardImages, photoDragType, reorderPhotos } from './photo-input.mjs';
import { PosterPreview } from './PosterPreview.jsx';
import { imageAccept, isImageFile } from './image-formats.mjs';
import { preparePhoto } from './photo-processing.mjs';
import { previewForPhoto } from './photo-preview.mjs';
import { localToday } from './activity.mjs';
import { monthDays, pickRange, shiftMonth } from './calendar.mjs';
import { CalendarSelect } from './CalendarSelect.jsx';
export { ArrowLeftIcon, ArrowRightIcon, CaretLeftIcon, CheckIcon, PlusIcon, TrashIcon };
export function IconButton({ label, children, ...props }) {
  return <button className="icon-button" type="button" aria-label={label} title={label} {...props}>{children}</button>;
}
export function Stepper({ step }) {
  return <ol className="stepper" aria-label="日记流程">{['填写', '预览', '归档'].map((name, index) => <li key={name} className={step === index ? 'current' : ''} aria-current={step === index ? 'step' : undefined}><span>{index + 1}</span><b>{name}</b></li>)}</ol>;
}
export function DateStrip({ dates, activeDate, days, recordedDates, writingDates, jobs, onSelect, onEdit, onShift, children }) {
  const today = localToday();
  const tabs = useRef(null), keyboardSelection = useRef(false);
  useEffect(() => {
    if (!keyboardSelection.current) return;
    keyboardSelection.current = false;
    tabs.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [activeDate]);
  function handleKey(event) {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (event.target.getAttribute('role') !== 'tab') return;
    event.preventDefault();
    keyboardSelection.current = true;
    onSelect(shiftDate(activeDate, event.key === 'ArrowLeft' ? -1 : 1));
  }
  return <section className="date-section" aria-label="日期选择"><div className="date-toolbar"><div className="date-range">
    <IconButton label="上一周" onClick={() => onShift(-1)}><CaretLeftIcon /></IconButton>
    <button className="range-trigger" onClick={onEdit}>{dates.length === 1 ? dateLabel(dates[0]) : `${dateLabel(dates[0])} — ${dateLabel(dates.at(-1))}`}<CalendarBlankIcon size={18} /></button>
    <IconButton label="下一周" onClick={() => onShift(1)}><CaretRightIcon /></IconButton>
  </div>{children}</div><div ref={tabs} className="date-tabs" role="tablist" aria-label="切换当天记录" onKeyDown={handleKey}>{dates.map(date => {
    const written = hasRecord(days[date]) || recordedDates.has(date);
    const job = jobs?.get(date);
    const ready = job?.status === 'ready' && job.posterUrl;
    const state = ready ? '待确认' : ({ awaiting_chat: '待接手', running: '生成中', validating: '核对中', archiving: '归档中', queued: '排队中', waiting: '待回应', needs_input: '待补充', failed: '未完成', interrupted: '已中断' })[job?.status];
    const writing = writingDates?.has(date) || state;
    const status = state || (writing ? '填写中' : written ? '' : '未写');
    return <button key={date} role="tab" aria-current={date === today ? "date" : undefined} data-ready={ready ? "true" : undefined} tabIndex={activeDate === date ? 0 : -1} aria-keyshortcuts="ArrowLeft ArrowRight" title="左右方向键切换日期，可跨周" aria-label={`${dateLabel(date)} ${weekday(date)}${status ? ` ${status}` : ''}`} aria-selected={activeDate === date} className={date === activeDate ? 'selected' : ''} onClick={() => onSelect(date)}><strong>{Number(date.slice(-2))}</strong><span>{weekday(date)}</span>{status ? <small className={`unwritten-label${writing ? ' writing-label' : ''}`}>{status}</small> : null}</button>;
  })}</div></section>;
}
export function DateDialog({ activeDate, onClose, onApply }) {
  const dialog = useRef(null), grid = useRef(null), keyboardDate = useRef(false);
  const [multi, setMulti] = useState(false), [start, setStart] = useState(activeDate), [end, setEnd] = useState('');
  const [month, setMonth] = useState(activeDate), [focused, setFocused] = useState(activeDate);
  const today = localToday(), cells = monthDays(month), year = Number(month.slice(0, 4));
  useEffect(() => {
    const element = dialog.current, opener = document.activeElement;
    element.showModal();
    const position = () => {
      const anchor = document.querySelector('.range-trigger')?.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      element.style.left = `${Math.max(12, Math.min(innerWidth - box.width - 12, (anchor?.left || innerWidth / 2) + (anchor?.width || 0) / 2 - box.width / 2))}px`;
      element.style.top = `${Math.max(12, Math.min((anchor?.bottom || 80) + 8, innerHeight - box.height - 12))}px`;
    };
    const observer = new ResizeObserver(position);
    observer.observe(element); window.addEventListener('resize', position); position();
    grid.current?.querySelector(`[data-date="${activeDate}"]`)?.focus({ preventScroll: true });
    return () => { observer.disconnect(); window.removeEventListener('resize', position); if (element.open) element.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    if (!keyboardDate.current) return;
    keyboardDate.current = false;
    grid.current?.querySelector(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
  }, [focused, month]);
  function pick(date) {
    if (!multi) { onApply([date]); return; }
    const range = pickRange(start, end, date);
    setStart(range.start); setEnd(range.end); setFocused(date); setMonth(date);
  }
  function key(event, date) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = offsets[event.key] ? shiftDate(date, offsets[event.key]) : event.key === 'Home' ? weekDates(date)[0] : event.key === 'End' ? weekDates(date)[6] : event.key === 'PageUp' ? shiftMonth(date, -1) : event.key === 'PageDown' ? shiftMonth(date, 1) : null;
    if (!next) return;
    event.preventDefault(); keyboardDate.current = true; setMonth(next); setFocused(next);
  }
  return <dialog ref={dialog} className="date-dialog calendar-popover" aria-labelledby="calendar-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === dialog.current) { const box = dialog.current.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose(); } }}>
    <div className="dialog-heading"><h2 id="calendar-title">选择日期</h2><IconButton label="关闭日期选择" onClick={onClose}><XIcon /></IconButton></div>
    <div className="calendar-presets" aria-label="快捷日期"><button onClick={() => onApply([today])}>今天</button><button onClick={() => onApply([shiftDate(today, -1)])}>昨天</button><button onClick={() => onApply(weekDates(today))}>本周</button></div>
    <div className="segmented"><button aria-pressed={!multi} className={!multi ? 'selected' : ''} onClick={() => { setMulti(false); setStart(activeDate); setEnd(''); }}>单天</button><button aria-pressed={multi} className={multi ? 'selected' : ''} onClick={() => { setMulti(true); setStart(''); setEnd(''); }}>多天</button></div>
    <div className="calendar-heading"><IconButton label="上个月" onClick={() => setMonth(shiftMonth(month, -1))}><CaretLeftIcon /></IconButton><div><CalendarSelect label="年份" value={year} onChange={value => setMonth(`${value}${month.slice(4, 7)}-01`)} options={Array.from({ length: 201 }, (_, index) => Number(today.slice(0, 4)) - 100 + index).concat(year).filter((item, index, all) => all.indexOf(item) === index).sort((a, b) => a - b).map(value => ({ value, label: `${value}年` }))} /><CalendarSelect label="月份" value={month.slice(5, 7)} onChange={value => setMonth(`${year}-${value}-01`)} options={Array.from({ length: 12 }, (_, index) => { const value = String(index + 1).padStart(2, '0'); return { value, label: `${index + 1}月` }; })} /></div><IconButton label="下个月" onClick={() => setMonth(shiftMonth(month, 1))}><CaretRightIcon /></IconButton></div>
    <div className="calendar-weekdays" aria-hidden="true">{['一', '二', '三', '四', '五', '六', '日'].map(day => <span key={day}>{day}</span>)}</div>
    <div ref={grid} className="calendar-grid" role="group" aria-label={`${year}年${Number(month.slice(5, 7))}月日历`}>{cells.map(date => {
      const edge = date === start || date === end, inside = start && end && date > start && date < end;
      return <button key={date} data-date={date} tabIndex={date === (cells.includes(focused) ? focused : `${month.slice(0, 7)}-01`) ? 0 : -1} aria-label={`${date} ${weekday(date)}`} aria-pressed={Boolean(edge || inside)} aria-current={date === today ? 'date' : undefined} className={[edge ? 'picked' : '', inside ? 'in-range' : '', date.slice(0, 7) !== month.slice(0, 7) ? 'outside-month' : ''].join(' ')} onClick={() => pick(date)} onKeyDown={event => key(event, date)}>{Number(date.slice(-2))}</button>;
    })}</div>
    <p className="calendar-hint" aria-live="polite">{!multi ? '点选一天，即可查看。' : !start ? '先选开始日期，再选结束日期。' : !end ? `${dateLabel(start)}起，再选结束日期。` : `${dateLabel(start)} — ${dateLabel(end)} · ${dateRange(start, end).length}天`}</p>
    <div className="calendar-footer"><span>切换不删除草稿</span>{multi ? <button className="primary" disabled={!start || !end} onClick={() => onApply(dateRange(start, end))}>应用日期</button> : <button onClick={onClose}>取消</button>}</div>
  </dialog>;
}
export function ClearDayDialog({ date, onClose, onConfirm }) {
  const dialog = useRef(null), cancel = useRef(null);
  useEffect(() => {
    const element = dialog.current, opener = document.activeElement;
    element.showModal();
    cancel.current.focus({ preventScroll: true });
    return () => { if (element.open) element.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className="date-dialog clear-dialog" aria-labelledby="clear-day-title" aria-describedby="clear-day-description" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-heading"><h2 id="clear-day-title">清空{dateLabel(date)}的记录？</h2><IconButton label="关闭清空确认" onClick={onClose}><XIcon /></IconButton></div>
    <p id="clear-day-description">将清空这一天草稿中的全部事件、文字和图片。<br />清空后无法撤销。</p>
    <div className="dialog-footer"><button ref={cancel} type="button" onClick={onClose}>取消</button><button type="button" className="danger" onClick={onConfirm}>确认清空</button></div>
  </dialog>;
}
export function Photo({ photo, onRemove, onReorder, previous, next, eventId, onTransfer, onRestore }) {
  const restore = useRef(null), shownUrl = useRef('');
  const [url, setUrl] = useState(''), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError('');
    (async () => {
      const result = await previewForPhoto(photo);
      if (!cancelled && result) {
        const previous = shownUrl.current;
        shownUrl.current = URL.createObjectURL(result); setUrl(shownUrl.current);
        if (previous) URL.revokeObjectURL(previous);
      }
    })().catch(problem => { if (!cancelled) setError(problem.message); });
    return () => { cancelled = true; };
  }, [photo.file, photo.bytes, photo.source, photo.originalSource, photo.name, Boolean(photo.photoProcessing), attempt]);
  useEffect(() => () => { if (shownUrl.current) URL.revokeObjectURL(shownUrl.current); }, []);
  return <div className="photo-frame" draggable={Boolean(onReorder)} title={onReorder ? '拖拽调整图片顺序' : undefined}
    onDragStart={input => { if (!onReorder) return; input.dataTransfer.setData(photoDragType, JSON.stringify({ eventId, photoId: photo.id })); input.dataTransfer.effectAllowed = 'move'; }}
    onDragOver={input => { if (onReorder && input.dataTransfer.types.includes(photoDragType)) { input.preventDefault(); input.dataTransfer.dropEffect = 'move'; } }}
    onDrop={input => { if (!onReorder || !input.dataTransfer.types.includes(photoDragType)) return; input.preventDefault(); input.stopPropagation(); try { const source = JSON.parse(input.dataTransfer.getData(photoDragType)); if (source.eventId === eventId) onReorder(source.photoId, photo.id); else onTransfer?.(source.eventId, source.photoId); } catch {} }}>
    {url ? <PosterPreview className="photo-preview" src={url} alt={photo.name} label={`查看图片：${photo.name}`} /> : error ? <div className="photo-decode-state" role="status"><span>{photo.missingOriginal ? '原图待恢复' : '无法预览'}</span><small>{photo.name}</small>{onRestore ? <button onClick={() => restore.current.click()} title={error}>重新选择原图</button> : <button onClick={() => setAttempt(value => value + 1)} title={error}>重试</button>}</div> : <span className="photo-decode-state" role="status">{photo.photoProcessing ? '正在处理…' : '正在读取图片…'}</span>}
    {url && (photo.photoProcessing || photo.photoError) ? <small className="photo-processing-status" role="status">{photo.photoProcessing ? '正在处理…' : photo.photoError}</small> : null}
    {onRestore ? <input ref={restore} type="file" accept={imageAccept} hidden aria-label={`恢复原图：${photo.name}`} onChange={async input => { const file = input.target.files[0]; input.target.value = ''; if (!file) return; try { await onRestore(file); } catch (problem) { setError(problem.message); } }} /> : null}
    {onRemove ? <button className="remove-photo" aria-label={`移除图片：${photo.name}`} onClick={onRemove}><XIcon size={16} weight="bold" /></button> : null}
    {onReorder ? <div className="photo-order"><button disabled={!previous} aria-label={`向前移动图片：${photo.name}`} onClick={() => onReorder(photo.id, previous)}>←</button><button disabled={!next} aria-label={`向后移动图片：${photo.name}`} onClick={() => onReorder(photo.id, next)}>→</button></div> : null}
  </div>;
}
export function EventRow({ event, index, total, onChange, onMove, onDelete, onError, onTransferPhoto, onUploadPending, onPhotoChange }) {
  const upload = useRef(null), text = useRef(null);
  useEffect(() => {
    const field = text.current;
    if (!field) return;
    let previousWidth = field.getBoundingClientRect().width;
    const fit = () => { field.style.height = '0px'; field.style.height = `${Math.max(60, field.scrollHeight + 2)}px`; };
    const observer = new ResizeObserver(() => { const width = field.getBoundingClientRect().width; if (width !== previousWidth) { previousWidth = width; fit(); } });
    fit(); observer.observe(field);
    return () => observer.disconnect();
  }, [event.text]);
  async function addPhotos(files, restoreId) {
    const selected = Array.from(files || []), images = selected.filter(isImageFile);
    if (images.length !== selected.length) onError?.('仅添加了图片文件，其他文件未上传。');
    if (upload.current) upload.current.value = '';
    if (!images.length) return;
    const claimed = new Set(), key = name => name.replace(/\.[^.]+$/, '').toLowerCase();
    const inputs = images.map(file => {
      const old = event.photos.find(photo => !claimed.has(photo.id) && (restoreId ? photo.id === restoreId : !photo.photoProcessing && (photo.missingOriginal || photo.file) && key(photo.name) === key(file.name)));
      if (old) claimed.add(old.id);
      return { file, old, id: old?.id || id(), request: id(), name: file.name || '粘贴图片.png' };
    });
    onUploadPending?.(images.length);
    // Reserve every slot synchronously, in selection order, before reading bytes.
    onChange(current => {
      const photos = [...current.photos];
      for (const input of inputs) {
        const position = photos.findIndex(photo => photo.id === input.id);
        const photo = { ...(position >= 0 ? photos[position] : { id: input.id, name: input.name, file: input.file, type: input.file.type, size: input.file.size, photoStorage: 'pending' }), photoProcessing: input.request, photoError: '' };
        if (position >= 0) photos[position] = photo;
        else if (!input.old) photos.push(photo);
      }
      return { ...current, photos };
    });
    await Promise.all(inputs.map(async input => {
      const update = change => {
        const apply = photo => photo.photoProcessing === input.request ? change(photo) : photo;
        if (onPhotoChange) onPhotoChange(input.id, apply);
        else onChange(current => ({ ...current, photos: current.photos.map(photo => photo.id === input.id ? apply(photo) : photo) }));
      };
      try {
        const result = await preparePhoto(input.file, input.id, input.name, owned => update(() => ({ ...owned, photoStorage: 'pending', photoProcessing: input.request })));
        update(() => ({ ...result, ...(result.photoStorage === 'pending' ? { photoError: '输入已保留 · 待处理' } : {}) }));
        if (result.photoStorage === 'pending') onError?.('图片处理未完成，输入已保留，可稍后重试。');
      } catch {
        update(photo => { const { photoProcessing, ...retained } = photo; return { ...retained, photoError: '读取失败 · 输入已保留' }; });
        onError?.('图片无法读取，输入已保留，请重新选择该图片。');
      } finally { onUploadPending?.(-1); }
    }));
  }

  function dropPhotos(input) {
    if (input.dataTransfer.types.includes(photoDragType)) {
      input.preventDefault();
      try { const source = JSON.parse(input.dataTransfer.getData(photoDragType)); onTransferPhoto?.(source.eventId, source.photoId); } catch {}
    } else if (input.dataTransfer.files.length) { input.preventDefault(); addPhotos(input.dataTransfer.files); }
  }
  return <article className="event-row"><div className="event-rail"><span>{String(index + 1).padStart(2, '0')}</span><i /></div><div className="event-content">
    <div className="event-actions" hidden={total === 1 && !event.text && !event.photos.length}>{total > 1 && <><IconButton label={`置顶事件 ${index + 1}`} disabled={index === 0} onClick={() => onMove(-index)}><ArrowLineUpIcon /></IconButton><IconButton label={`上移事件 ${index + 1}`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUpIcon /></IconButton><IconButton label={`下移事件 ${index + 1}`} disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDownIcon /></IconButton><IconButton label={`置底事件 ${index + 1}`} disabled={index === total - 1} onClick={() => onMove(total - index - 1)}><ArrowLineDownIcon /></IconButton></>}<IconButton label={`删除事件 ${index + 1}`} onClick={onDelete}><TrashIcon /></IconButton></div>
    {event.unassigned ? <p className="muted">待关联图片 · 拖入对应事件</p> : null}
    <label className="sr-only" htmlFor={`event-${event.id}`}>事件 {index + 1} 的内容</label><textarea ref={text} id={`event-${event.id}`} placeholder="写下这件事，图片可选…" value={event.text} onPaste={input => { const images = clipboardImages(input.clipboardData); if (images.length) { input.preventDefault(); addPhotos(images); } }} onChange={input => onChange(current => ({ ...current, text: input.target.value }))} />
    <div className="photo-list" onDragOver={input => { if (input.dataTransfer.types.includes('Files') || input.dataTransfer.types.includes(photoDragType)) input.preventDefault(); }} onDrop={dropPhotos}><button className="upload-button" title="支持选择多张图片；选中本事件输入框后可用 ⌘V / Ctrl+V 粘贴图片" aria-label={`事件 ${index + 1} 添加图片`} onClick={() => upload.current.click()}><PlusIcon size={24} /><span>添加图片</span></button>{event.photos.map((photo, position) => <Photo key={photo.id} photo={photo} eventId={event.id} onTransfer={onTransferPhoto} onRestore={file => addPhotos([file], photo.id)} previous={event.photos[position - 1]?.id} next={event.photos[position + 1]?.id} onReorder={(source, target) => onChange(current => ({ ...current, photos: reorderPhotos(current.photos, source, target) }))} onRemove={() => onChange(current => ({ ...current, photos: current.photos.filter(item => item.id !== photo.id) }))} />)}<input ref={upload} type="file" accept={imageAccept} multiple hidden aria-label={`事件 ${index + 1} 上传图片`} onChange={input => addPhotos(input.target.files)} /></div>
  </div></article>;
}
