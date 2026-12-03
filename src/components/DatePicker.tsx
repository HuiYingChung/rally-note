'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { formatDisplayDate, todayLocal } from '@/lib/clock';
import { isCalendarDate, monthDays, shiftMonth } from '@/lib/noteViews';
import { DropdownDisplay } from './WrappingSelect';
import styles from './DatePicker.module.css';

interface DatePickerProps {
  label: string;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  clearLabel?: string;
  markedDates?: readonly string[];
  markerLabel?: string;
  initialMonth?: string;
  defaultOpen?: boolean;
  min?: string;
  max?: string;
  id?: string;
  disabled?: boolean;
  specialOption?: { value: string; label: string };
}

export default function DatePicker({ label, value, onChange, placeholder = 'Choose a date', clearLabel,
  markedDates = [], markerLabel, initialMonth, defaultOpen = false, min, max, id, disabled, specialOption }: DatePickerProps) {
  const uid = useId();
  const triggerId = id || uid;
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const today = todayLocal();
  const initial = initialMonth?.slice(0, 7) || today.slice(0, 7);
  const openMonth = isCalendarDate(value) ? value.slice(0, 7) : isCalendarDate(initial + '-01') ? initial : today.slice(0, 7);
  const [open, setOpen] = useState(defaultOpen);
  const [month, setMonth] = useState(openMonth);
  const [activeDate, setActiveDate] = useState(value || today);
  const pendingFocus = useRef('');
  const grid = useRef<HTMLDivElement>(null);
  const dates = monthDays(month);
  const enabledDays = dates.days.filter(date => (!min || date >= min) && (!max || date <= max));
  const tabDate = [activeDate, value, today].find(date => enabledDays.includes(date)) ?? enabledDays[0];
  const marked = new Set(markedDates);
  const chosen = isCalendarDate(value) ? formatDisplayDate(value) : specialOption && specialOption.value === value ? specialOption.label : placeholder;
  function choose(date: string) {
    setOpen(false);
    onChange(date);
    trigger.current?.focus();
  }
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = new Date(date + 'T12:00:00Z');
    let offset: number;
    switch (event.key) {
      case 'ArrowLeft': offset = -1; break;
      case 'ArrowRight': offset = 1; break;
      case 'ArrowUp': offset = -7; break;
      case 'ArrowDown': offset = 7; break;
      case 'Home': offset = -next.getUTCDay(); break;
      case 'End': offset = 6 - next.getUTCDay(); break;
      default: return;
    }
    event.preventDefault();
    next.setUTCDate(next.getUTCDate() + offset);
    if (next.getUTCFullYear() < 1 || next.getUTCFullYear() > 9999) return;
    const day = next.toISOString().slice(0, 10);
    if ((min && day < min) || (max && day > max) || day === date) return;
    pendingFocus.current = day;
    setMonth(day.slice(0, 7));
    setActiveDate(day);
  }
  useLayoutEffect(() => {
    if (pendingFocus.current) {
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${pendingFocus.current}"]`)?.focus();
      pendingFocus.current = '';
    }
  }, [activeDate, month]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <div ref={wrapper} className={styles.picker} onKeyDown={event => {
    if (event.key === 'Escape' && open) { setOpen(false); trigger.current?.focus(); }
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={triggerId}>{label}</label>
    <button type="button" ref={trigger} className={styles.trigger} id={triggerId} disabled={disabled} autoFocus={defaultOpen}
      aria-label={label + ', ' + chosen} aria-expanded={open} aria-controls={uid + '-calendar'} onClick={() => {
        setMonth(openMonth); setActiveDate(value || today); setOpen(!open);
      }}>
      <DropdownDisplay label={chosen} />
    </button>
    {open && <div id={uid + '-calendar'} role="group" aria-label={label + ' calendar'} className={styles.panel}>
      <div className={styles.heading}>
        <button type="button" aria-label="Previous month" disabled={month <= (min?.slice(0, 7) || '0001-01')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <strong aria-live="polite">{new Date(month + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
        <button type="button" aria-label="Next month" disabled={month >= (max?.slice(0, 7) || '9999-12')} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>
      <div className={styles.grid} ref={grid}>
        {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <span key={d} className={styles.weekday}>{d}</span>)}
        {Array.from({length: dates.firstWeekday}, (_, i) => <span key={'blank' + i} />)}
        {dates.days.map(date => <button type="button" key={date} className={styles.day}
          disabled={!!((min && date < min) || (max && date > max))}
          data-date={date} tabIndex={date === tabDate ? 0 : -1}
          onFocus={() => setActiveDate(date)} onKeyDown={event => moveFocus(event, date)}
          aria-label={formatDisplayDate(date) + (marked.has(date) && markerLabel ? ' · ' + markerLabel : '')}
          aria-pressed={date === value} aria-current={date === today ? 'date' : undefined}
          onClick={() => choose(date)}>{Number(date.slice(-2))}
          {marked.has(date) && <span aria-hidden="true" className={styles.dot} />}
        </button>)}
      </div>
      {markerLabel && marked.size > 0 && <p className={styles.legend}>• {markerLabel}</p>}
      {clearLabel && <button className={styles.option} type="button" onClick={() => choose('')}>{clearLabel}</button>}
      {specialOption && <button className={styles.option} type="button" onClick={() => choose(specialOption.value)}>{specialOption.label}</button>}
    </div>}
  </div>;
}
