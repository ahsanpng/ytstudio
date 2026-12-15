import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Custom-built controls. No browser-native dropdowns, checkboxes, sliders,
// date/time pickers, accordions, or dialogs are shown anywhere in the site.

export function Chevron({ open = false, direction = 'down' }) {
  const rotate = direction === 'left' ? 90 : direction === 'right' ? -90 : direction === 'up' ? 180 : 0;
  return (
    <svg className={`customChevron ${open ? 'open' : ''}`} width="14" height="14" viewBox="0 0 14 14"
      aria-hidden="true" style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}>
      <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Fixed-position popover so menus never clip inside cards.
function usePopover(open, anchorRef, { matchWidth = true, minWidth = 200 } = {}) {
  const [style, setStyle] = useState(null);
  const update = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(Math.max(matchWidth ? rect.width : minWidth, minWidth), window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const flip = spaceBelow < 260 && rect.top > spaceBelow;
    setStyle(flip
      ? { left, width, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.max(160, rect.top - 16) }
      : { left, width, top: rect.bottom + 6, maxHeight: Math.max(160, spaceBelow - 16) });
  }, [anchorRef, matchWidth, minWidth]);
  useEffect(() => {
    if (!open) return undefined;
    update();
    addEventListener('resize', update);
    addEventListener('scroll', update, true);
    return () => { removeEventListener('resize', update); removeEventListener('scroll', update, true); };
  }, [open, update]);
  return style;
}

function useOutsideClose(open, refs, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => {
      if (refs.every(ref => !ref.current?.contains(event.target))) close();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, close]); // eslint-disable-line react-hooks/exhaustive-deps
}

const normalizeOptions = options => (options || []).map(option =>
  typeof option === 'object' && option !== null
    ? { value: option.value, label: option.label ?? String(option.value), disabled: Boolean(option.disabled) }
    : { value: option, label: String(option), disabled: false });

export function CustomSelect({ value, onChange, options, ariaLabel, disabled = false, placeholder = 'Select', className = '' }) {
  const opts = normalizeOptions(options);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typeaheadRef = useRef({ text: '', at: 0 });
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();
  const selectedIndex = opts.findIndex(option => String(option.value) === String(value));
  const selected = opts[selectedIndex];
  const style = usePopover(open, buttonRef);
  const close = useCallback((focusBack = false) => {
    setOpen(false);
    if (focusBack) buttonRef.current?.focus();
  }, []);
  useOutsideClose(open, [buttonRef, listRef], useCallback(() => close(false), [close]));

  const firstEnabled = fromEnd => {
    const order = opts.map((_, index) => fromEnd ? opts.length - 1 - index : index);
    return order.find(index => !opts[index].disabled) ?? 0;
  };
  const openList = (startAt = selectedIndex >= 0 ? selectedIndex : 0) => {
    if (disabled || !opts.length) return;
    setActive(opts[startAt]?.disabled ? firstEnabled(startAt > 0) : startAt);
    setOpen(true);
    requestAnimationFrame(() => listRef.current?.focus());
  };
  const choose = index => {
    const option = opts[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close(true);
  };
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[id="${CSS.escape(`${listId}-${active}`)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);
  const move = delta => setActive(current => {
    let next = current;
    for (let i = 0; i < opts.length; i += 1) {
      next = (next + delta + opts.length) % opts.length;
      if (!opts[next].disabled) break;
    }
    return next;
  });

  return (
    <span className={`customSelect ${className}`}>
      <button type="button" ref={buttonRef} className="customSelectButton" disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={ariaLabel}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openList(selectedIndex >= 0 ? selectedIndex : event.key === 'ArrowDown' ? 0 : opts.length - 1);
          }
        }}>
        <span className={selected ? '' : 'customPlaceholder'}>{selected ? selected.label : placeholder}</span>
        <Chevron open={open} />
      </button>
      {open && style && createPortal(
        <div ref={listRef} id={listId} role="listbox" tabIndex={-1} aria-label={ariaLabel || 'Options'}
          aria-activedescendant={`${listId}-${active}`} className="customPopover customSelectList" style={style}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
            else if (event.key === 'Home') { event.preventDefault(); setActive(firstEnabled(false)); }
            else if (event.key === 'End') { event.preventDefault(); setActive(firstEnabled(true)); }
            else if (event.key === 'PageDown') { event.preventDefault(); for (let i = 0; i < 5; i += 1) move(1); }
            else if (event.key === 'PageUp') { event.preventDefault(); for (let i = 0; i < 5; i += 1) move(-1); }
            else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(active); }
            else if (event.key === 'Escape') { event.preventDefault(); close(true); }
            else if (event.key === 'Tab') { close(true); }
            else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
              const now = Date.now();
              const buffer = now - typeaheadRef.current.at > 700 ? event.key : typeaheadRef.current.text + event.key;
              typeaheadRef.current = { text: buffer, at: now };
              const needle = buffer.toLowerCase();
              const repeated = [...needle].every(char => char === needle[0]);
              const start = repeated && needle.length > 1 ? active + 1 : 0;
              const order = opts.map((_, index) => (start + index) % opts.length);
              const found = order.find(index => !opts[index].disabled
                && opts[index].label.toLowerCase().startsWith(repeated ? needle[0] : needle));
              if (found !== undefined) setActive(found);
            }
          }}>
          {opts.map((option, index) => (
            <div key={`${String(option.value)}-${index}`} id={`${listId}-${index}`} role="option"
              aria-selected={index === selectedIndex} aria-disabled={option.disabled || undefined}
              className={`customOption ${index === active ? 'active' : ''} ${index === selectedIndex ? 'selected' : ''} ${option.disabled ? 'disabled' : ''}`}
              onMouseEnter={() => { if (!option.disabled) setActive(index); }}
              onClick={() => choose(index)}>
              <span>{option.label}</span>
              {index === selectedIndex && <span className="customOptionCheck" aria-hidden="true">✓</span>}
            </div>
          ))}
          {!opts.length && <div className="customOption disabled">No options</div>}
        </div>, document.body)}
    </span>
  );
}

export function CustomCheckbox({ checked, onChange, label, ariaLabel, disabled = false, variant = 'checkbox', className = '' }) {
  const isToggle = variant === 'toggle';
  return (
    <button type="button" role={isToggle ? 'switch' : 'checkbox'} aria-checked={Boolean(checked)}
      aria-label={label ? undefined : ariaLabel} disabled={disabled}
      className={`customCheck ${isToggle ? 'customToggle' : ''} ${checked ? 'checked' : ''} ${className}`}
      onClick={() => onChange(!checked)}>
      {isToggle
        ? <span className="customToggleTrack" aria-hidden="true"><span className="customToggleThumb" /></span>
        : <span className="customCheckBox" aria-hidden="true">
            <svg width="11" height="11" viewBox="0 0 12 12"><path d="M2 6.5L4.8 9 10 3" fill="none"
              stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>}
      {label && <span className="customCheckLabel">{label}</span>}
    </button>
  );
}

const decimalsOf = step => (String(step).split('.')[1] || '').length;

export function CustomNumber({ value, onChange, min, max, step = 1, ariaLabel, disabled = false, className = '' }) {
  const [text, setText] = useState(null);
  const clamp = number => {
    let next = number;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return Number(next.toFixed(decimalsOf(step)));
  };
  const commit = raw => {
    const parsed = Number(raw);
    if (raw === '' || raw === '-' || !Number.isFinite(parsed)) { setText(null); return; }
    onChange(String(clamp(parsed)));
    setText(null);
  };
  const bump = delta => {
    const current = Number(text ?? value);
    const base = Number.isFinite(current) ? current : (min ?? 0);
    setText(null);
    onChange(String(clamp(base + delta * step)));
  };
  const numeric = Number(value);
  return (
    <span className={`customNumber ${className}`}>
      <button type="button" aria-label={`Decrease ${ariaLabel || 'value'}`}
        disabled={disabled || (min !== undefined && numeric <= min)}
        onClick={() => bump(-1)}>−</button>
      <input type="text" inputMode="decimal" value={text ?? value ?? ''} disabled={disabled} aria-label={ariaLabel}
        onFocus={event => event.target.select()}
        onChange={event => {
          const next = event.target.value;
          if (!/^-?\d*\.?\d*$/.test(next)) return;
          setText(next);
          const parsed = Number(next);
          if (next !== '' && next !== '-' && next !== '.' && Number.isFinite(parsed)
            && (min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
            onChange(String(parsed));
          }
        }}
        onBlur={event => commit(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'ArrowUp') { event.preventDefault(); bump(1); }
          else if (event.key === 'ArrowDown') { event.preventDefault(); bump(-1); }
          else if (event.key === 'Enter') { event.preventDefault(); commit(event.currentTarget.value); }
          else if (event.key === 'Escape') { setText(null); }
        }} />
      <button type="button" aria-label={`Increase ${ariaLabel || 'value'}`}
        disabled={disabled || (max !== undefined && numeric >= max)}
        onClick={() => bump(1)}>+</button>
    </span>
  );
}

export function CustomRange({ value, onChange, min = 0, max = 100, step = 1, label, unit = '', ariaLabel, disabled = false }) {
  const trackRef = useRef(null);
  const numeric = Math.min(max, Math.max(min, Number(value) || 0));
  const pct = max === min ? 0 : ((numeric - min) / (max - min)) * 100;
  const format = number => Number(number.toFixed(decimalsOf(step))).toString();
  const setFromClientX = clientX => {
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = min + ratio * (max - min);
    const snapped = min + Math.round((raw - min) / step) * step;
    onChange(Number(Math.min(max, Math.max(min, snapped)).toFixed(decimalsOf(step))));
  };
  return (
    <span className="customRangeWrap">
      {(label || unit) && <span className="customRangeHead">
        {label && <span>{label}</span>}<strong>{format(numeric)}{unit}</strong></span>}
      <span ref={trackRef} role="slider" tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel || label || 'Value'} aria-valuemin={min} aria-valuemax={max}
        aria-valuenow={numeric} aria-valuetext={`${format(numeric)}${unit}`}
        className={`customRange ${disabled ? 'disabled' : ''}`}
        onPointerDown={event => {
          if (disabled) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setFromClientX(event.clientX);
        }}
        onPointerMove={event => { if (event.buttons === 1 && !disabled) setFromClientX(event.clientX); }}
        onKeyDown={event => {
          const big = step * 10;
          const moves = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: big, PageDown: -big };
          if (event.key === 'Home') { event.preventDefault(); onChange(min); }
          else if (event.key === 'End') { event.preventDefault(); onChange(max); }
          else if (moves[event.key]) {
            event.preventDefault();
            onChange(Number(Math.min(max, Math.max(min, numeric + moves[event.key])).toFixed(decimalsOf(step))));
          }
        }}>
        <span className="customRangeFill" style={{ width: `${pct}%` }} />
        <span className="customRangeThumb" style={{ left: `${pct}%` }} />
      </span>
    </span>
  );
}

// ---- Date / time helpers (local values, exact API formats) ----
const pad = number => String(number).padStart(2, '0');
const toDateValue = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDateValue = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function CalendarGrid({ value, onPick }) {
  const selected = parseDateValue(value);
  const [viewMonth, setViewMonth] = useState(() => {
    const base = selected || new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayValue = toDateValue(new Date());
  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, month, day));
  return (
    <div className="customCalendar">
      <div className="customCalendarHead">
        <button type="button" aria-label="Previous month"
          onClick={() => setViewMonth(new Date(year, month - 1, 1))}><Chevron direction="left" /></button>
        <strong>{MONTHS[month]} {year}</strong>
        <button type="button" aria-label="Next month"
          onClick={() => setViewMonth(new Date(year, month + 1, 1))}><Chevron direction="right" /></button>
      </div>
      <div className="customCalendarWeek" aria-hidden="true">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span key={day}>{day}</span>)}
      </div>
      <div className="customCalendarDays" role="grid" aria-label={`${MONTHS[month]} ${year}`}
        onKeyDown={event => {
          const offsets = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
          if (!(event.key in offsets)) return;
          const buttons = [...event.currentTarget.querySelectorAll('button')];
          const index = buttons.indexOf(document.activeElement);
          if (index < 0) return;
          event.preventDefault();
          buttons[Math.max(0, Math.min(buttons.length - 1, index + offsets[event.key]))]?.focus();
        }}>
        {cells.map((date, index) => date === null
          ? <span key={`empty-${index}`} />
          : <button type="button" key={toDateValue(date)}
              aria-label={date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
              aria-pressed={toDateValue(date) === value}
              className={`${toDateValue(date) === value ? 'selected' : ''} ${toDateValue(date) === todayValue ? 'today' : ''}`}
              onClick={() => onPick(toDateValue(date))}>{date.getDate()}</button>)}
      </div>
    </div>
  );
}

function TimeField({ label, current, max, onSet }) {
  const [text, setText] = useState(null);
  const commit = raw => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    if (digits) onSet(Math.min(max, Number(digits)));
    setText(null);
  };
  return (
    <input type="text" inputMode="numeric" aria-label={label} value={text ?? pad(current)}
      onFocus={event => event.target.select()}
      onChange={event => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, 2);
        setText(digits);
        if (digits.length === 2) onSet(Math.min(max, Number(digits)));
      }}
      onBlur={event => commit(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit(event.currentTarget.value); }
        else if (event.key === 'Escape') setText(null);
      }} />
  );
}

function TimeColumns({ value, onChange }) {
  const [hourText = '00', minuteText = '00'] = String(value || '00:00').split(':');
  const hour = Math.min(23, Math.max(0, Number(hourText) || 0));
  const minute = Math.min(59, Math.max(0, Number(minuteText) || 0));
  const set = (nextHour, nextMinute) =>
    onChange(`${pad((nextHour + 24) % 24)}:${pad((nextMinute + 60) % 60)}`);
  const column = (label, current, step, max, apply, setAbsolute) => (
    <div className="customTimeColumn">
      <span>{label}</span>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => apply(step)}><Chevron direction="up" /></button>
      <TimeField label={label} current={current} max={max} onSet={setAbsolute} />
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => apply(-step)}><Chevron /></button>
    </div>
  );
  return (
    <div className="customTime">
      {column('Hour', hour, 1, 23, delta => set(hour + delta, minute), next => set(next, minute))}
      <strong className="customTimeColon">:</strong>
      {column('Minute', minute, 5, 59, delta => set(hour, minute + delta), next => set(hour, next))}
      <div className="customTimeQuick">
        {[0, 15, 30, 45].map(quick => (
          <button type="button" key={quick} className={minute === quick ? 'selected' : ''}
            onClick={() => set(hour, quick)}>:{pad(quick)}</button>
        ))}
      </div>
    </div>
  );
}

function PickerShell({ display, ariaLabel, disabled, children, width = 280 }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const style = usePopover(open, buttonRef, { matchWidth: false, minWidth: width });
  const close = useCallback((focusBack = false) => {
    setOpen(false);
    if (focusBack) buttonRef.current?.focus();
  }, []);
  useOutsideClose(open, [buttonRef, panelRef], useCallback(() => close(false), [close]));
  useEffect(() => {
    if (!open || !style) return;
    const panel = panelRef.current;
    (panel?.querySelector('button.selected, button.today, input, button'))?.focus();
  }, [open, Boolean(style)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="customPicker">
      <button type="button" ref={buttonRef} className="customSelectButton" disabled={disabled}
        aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); close(true); } }}
        onClick={() => setOpen(current => !current)}>
        <span className={display ? '' : 'customPlaceholder'}>{display || 'Select'}</span>
        <Chevron open={open} />
      </button>
      {open && style && createPortal(
        <div ref={panelRef} role="dialog" aria-label={ariaLabel || 'Picker'}
          className="customPopover customPickerPanel" style={style}
          onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close(true); } }}>
          {children(close)}
        </div>, document.body)}
    </span>
  );
}

export function CustomDate({ value, onChange, ariaLabel, disabled = false }) {
  const date = parseDateValue(value);
  const display = date
    ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  return (
    <PickerShell display={display} ariaLabel={ariaLabel || 'Date'} disabled={disabled}>
      {close => <>
        <CalendarGrid value={value} onPick={next => { onChange(next); close(true); }} />
        <div className="customPickerFoot">
          <button type="button" className="ghost" onClick={() => { onChange(toDateValue(new Date())); close(true); }}>Today</button>
          <button type="button" className="ghost" onClick={() => { onChange(''); close(true); }}>Clear</button>
        </div>
      </>}
    </PickerShell>
  );
}

export function CustomTime({ value, onChange, ariaLabel, disabled = false }) {
  return (
    <PickerShell display={value || ''} ariaLabel={ariaLabel || 'Time'} disabled={disabled} width={240}>
      {close => <>
        <TimeColumns value={value || '00:00'} onChange={onChange} />
        <div className="customPickerFoot">
          <button type="button" className="primary" onClick={() => close(true)}>Done</button>
        </div>
      </>}
    </PickerShell>
  );
}

export function CustomDateTime({ value, onChange, ariaLabel, disabled = false }) {
  const [datePart = '', timePart = '00:00'] = String(value || '').split('T');
  const date = parseDateValue(datePart);
  const display = date
    ? `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${timePart.slice(0, 5)}`
    : '';
  return (
    <PickerShell display={display} ariaLabel={ariaLabel || 'Date and time'} disabled={disabled} width={300}>
      {close => <>
        <CalendarGrid value={datePart}
          onPick={next => onChange(`${next}T${(timePart || '00:00').slice(0, 5)}`)} />
        <TimeColumns value={(timePart || '00:00').slice(0, 5)}
          onChange={next => onChange(`${datePart || toDateValue(new Date())}T${next}`)} />
        <div className="customPickerFoot">
          <button type="button" className="ghost" onClick={() => { onChange(''); close(true); }}>Clear</button>
          <button type="button" className="primary" onClick={() => close(true)}>Done</button>
        </div>
      </>}
    </PickerShell>
  );
}

// Interface only: shows the selected file name/size; the backend decides
// whether a file type/size is acceptable.
export function CustomFile({ multiple = false, onFiles, onClear, buttonText = 'Choose file', ariaLabel, disabled = false, resetKey }) {
  const inputRef = useRef(null);
  const [names, setNames] = useState([]);
  const resetRef = useRef(resetKey);
  useEffect(() => {
    if (resetRef.current !== resetKey) { resetRef.current = resetKey; setNames([]); }
  }, [resetKey]);
  return (
    <span className="customFile">
      <button type="button" className="secondary customFileButton" disabled={disabled}
        aria-label={ariaLabel || buttonText} onClick={() => inputRef.current?.click()}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M7 10V2M4 4.5L7 1.8l3 2.7M2 10.5v1.7h10v-1.7" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {buttonText}
      </button>
      <span className="customFileName">{names.length ? names.join(', ') : 'No file chosen'}</span>
      {names.length > 0 && (
        <button type="button" className="customFileClear" aria-label="Clear chosen file"
          onClick={() => { setNames([]); if (inputRef.current) inputRef.current.value = ''; onClear?.(); }}>×</button>
      )}
      {/* Hidden mechanism only; the visible picker above is fully custom. */}
      <input ref={inputRef} type="file" multiple={multiple} hidden tabIndex={-1}
        aria-hidden="true"
        onChange={event => {
          const files = [...event.target.files];
          setNames(files.map(file => `${file.name} (${file.size} bytes)`));
          if (files.length) onFiles(files);
          event.target.value = '';
        }} />
    </span>
  );
}

export function CustomAccordion({ title, children, defaultOpen = false, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <div className={`customAccordion ${className}`}>
      <button type="button" className="customAccordionHead" aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen(current => !current)}>
        <span>{title}</span>
        <Chevron open={open} />
      </button>
      <div id={panelId} role="region" hidden={!open} className="customAccordionBody">{children}</div>
    </div>
  );
}

// ---- Custom confirm / prompt dialogs (replace native confirm/prompt) ----
let dialogListener = null;
const dialogQueue = [];
const askDialog = request => new Promise(resolve => {
  if (!dialogListener) { resolve(request.kind === 'prompt' ? null : false); return; }
  dialogListener({ ...request, resolve });
});
export const confirmDialog = (message, options = {}) =>
  askDialog({ kind: 'confirm', message, confirmLabel: options.confirmLabel || 'Confirm', danger: Boolean(options.danger) });
export const promptDialog = (message, options = {}) =>
  askDialog({ kind: 'prompt', message, confirmLabel: options.confirmLabel || 'Continue', password: Boolean(options.password), danger: Boolean(options.danger) });

export function DialogHost() {
  const [request, setRequest] = useState(null);
  const [text, setText] = useState('');
  const cancelRef = useRef(null);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const returnFocusRef = useRef(null);
  const requestRef = useRef(null);
  useEffect(() => {
    dialogListener = next => {
      if (requestRef.current) { dialogQueue.push(next); return; }
      returnFocusRef.current = document.activeElement;
      requestRef.current = next;
      setText('');
      setRequest(next);
    };
    return () => { dialogListener = null; };
  }, []);
  useEffect(() => {
    if (!request) return;
    (request.kind === 'prompt' ? inputRef : cancelRef).current?.focus();
  }, [request]);
  if (!request) return null;
  const finish = result => {
    request.resolve(result);
    const next = dialogQueue.shift() || null;
    requestRef.current = next;
    setText('');
    setRequest(next);
    if (!next) returnFocusRef.current?.focus?.();
  };
  const cancel = () => finish(request.kind === 'prompt' ? null : false);
  const accept = () => finish(request.kind === 'prompt' ? text : true);
  return createPortal(
    <div className="customDialogOverlay" onPointerDown={event => { if (event.target === event.currentTarget) cancel(); }}>
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-label={request.message} className="customDialog"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); cancel(); }
          else if (event.key === 'Enter' && request.kind === 'prompt') { event.preventDefault(); accept(); }
          else if (event.key === 'Tab') {
            const focusable = [...dialogRef.current.querySelectorAll('button, input')]
              .filter(el => !el.disabled);
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          }
        }}>
        <p>{request.message}</p>
        {request.kind === 'prompt' && (
          <input ref={inputRef} type={request.password ? 'password' : 'text'} value={text}
            autoComplete={request.password ? 'current-password' : 'off'}
            aria-label={request.message} onChange={event => setText(event.target.value)} />
        )}
        <div className="buttonRow customDialogActions">
          <button type="button" ref={cancelRef} className="ghost" onClick={cancel}>Cancel</button>
          <button type="button" className={request.danger ? 'danger customDialogDanger' : 'primary'}
            onClick={accept}>{request.confirmLabel}</button>
        </div>
      </div>
    </div>, document.body);
}
