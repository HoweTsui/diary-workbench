import { useEffect, useId, useRef, useState } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown';

// A bounded, scrollable list inside the calendar's modal top layer.
export function CalendarSelect({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false), [cursor, setCursor] = useState(value);
  const root = useRef(null), trigger = useRef(null), list = useRef(null), id = useId();
  useEffect(() => {
    if (!open) return;
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    list.current?.focus({ preventScroll: true });
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const option = list.current?.querySelector('[data-active="true"]');
    if (option) list.current.scrollTop = option.offsetTop - (list.current.clientHeight - option.offsetHeight) / 2;
  }, [open, cursor]);
  function close() { setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  function choose(next) { onChange(next); close(); }
  function key(event) {
    const index = options.findIndex(option => option.value === cursor);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1, PageDown: index + 7, PageUp: index - 7 }[event.key];
    if (next !== undefined) { event.preventDefault(); setCursor(options[Math.max(0, Math.min(options.length - 1, next))].value); }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(cursor); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Tab') setOpen(false);
  }
  return <div ref={root} className="calendar-select" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="calendar-select-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => { setCursor(value); setOpen(!open); }} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setCursor(value); setOpen(true); } }}>
      {options.find(option => option.value === value)?.label}<CaretDownIcon size={14} />
    </button>
    {open ? <div ref={list} id={id} className="calendar-select-options" role="listbox" tabIndex={0} aria-label={label} aria-activedescendant={`${id}-${cursor}`} onKeyDown={key}>
      {options.map(option => <div key={option.value} id={`${id}-${option.value}`} role="option" aria-selected={option.value === value} data-active={option.value === cursor} onClick={() => choose(option.value)}>{option.label}</div>)}
    </div> : null}
  </div>;
}
