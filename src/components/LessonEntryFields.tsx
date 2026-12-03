'use client';

import { useEffect, useRef, useState } from 'react';
import { formatDisplayTime, TIMEZONE } from '@/lib/clock';
import { getLessonFavorites, type LessonFavorites } from '@/lib/lesson-favorites';
import { DropdownChevron } from './WrappingSelect';
import styles from './LessonEntryFields.module.css';

type FieldName = 'coach' | 'location';

function FavoriteField({ id, name, value, favorites, disabled, onChange, error }: {
  id: string;
  name: FieldName;
  value: string;
  favorites: string[];
  disabled?: boolean;
  onChange: (value: string) => void;
  error?: string;
}) {
  const label = name === 'coach' ? 'Coach' : 'Location';
  const listId = favorites.length ? id + '-favorites' : undefined;
  const describedBy = error ? id + '-error' : undefined;
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const matches = favorites.filter(item => item.toLowerCase().includes(filter.toLowerCase().trim()));
  const expanded = !!listId && open && !disabled && matches.length > 0;

  function showAll() {
    setFilter('');
    setActive(-1);
    setOpen(true);
  }

  function choose(item: string) {
    onChange(item);
    setOpen(false);
    setActive(-1);
    input.current?.focus();
  }

  return <div className="form-group">
    <label htmlFor={id}>{label}</label>
    <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <div className={styles.entry}>
        <input id={id} ref={input} type="text" value={value} disabled={disabled} autoComplete="off"
          role={listId ? 'combobox' : undefined} aria-autocomplete={listId ? 'list' : undefined}
          aria-expanded={listId ? expanded : undefined} aria-controls={listId}
          aria-activedescendant={expanded && active >= 0 ? listId + '-' + active : undefined}
          aria-required="true" aria-invalid={error ? true : undefined} aria-describedby={describedBy}
          placeholder={name === 'coach' ? 'Choose a coach or enter a name' : 'Choose a location or enter a venue'}
          onClick={showAll} onChange={event => {
            onChange(event.target.value);
            setFilter(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={event => {
            if (!listId || event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const count = expanded ? matches.length : favorites.length;
              if (!expanded) showAll();
              const current = expanded ? active : -1;
              if (event.key === 'ArrowDown') setActive((current + 1) % count);
              else setActive(current > 0 ? current - 1 : count - 1);
            } else if (expanded && event.key === 'Enter' && matches[active]) {
              event.preventDefault();
              choose(matches[active]);
            } else if (expanded && event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
            }
          }} />
        {listId && <button type="button" tabIndex={-1} className={styles.arrow} disabled={disabled}
          aria-label={name === 'coach' ? 'Show saved coaches' : 'Show saved locations'}
          aria-expanded={expanded} aria-controls={listId}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            input.current?.focus();
            if (expanded && !filter) setOpen(false); else showAll();
          }}><DropdownChevron /></button>}
      </div>
      {listId && <ul id={listId} role="listbox" aria-label={'Saved ' + (name === 'coach' ? 'coaches' : 'locations')}
        className={styles.options} hidden={!expanded}>
        {matches.map((item, index) => <li key={item} id={listId + '-' + index} role="option" aria-selected={active === index}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>{item}</li>)}
      </ul>}
    </div>
    {error && <p id={describedBy} className="field-error" role="alert">{error}</p>}
  </div>;
}

export default function LessonEntryFields({ time, coach, location, onTimeChange, onCoachChange, onLocationChange,
  idPrefix = '', timezone = TIMEZONE, disabled, errors }: {
  time: string;
  onTimeChange: (value: string) => void;
  coach: string;
  location: string;
  onCoachChange: (value: string) => void;
  onLocationChange: (value: string) => void;
  idPrefix?: string;
  timezone?: string;
  disabled?: boolean;
  errors?: Partial<Record<FieldName | 'time', string>>;
}) {
  const [favorites, setFavorites] = useState<LessonFavorites>({ coaches: [], locations: [], times: [] });
  const [showTimes, setShowTimes] = useState(false);
  const timesButton = useRef<HTMLButtonElement>(null);
  const timeId = idPrefix + 'time';
  useEffect(() => {
    let mounted = true;
    getLessonFavorites().then(saved => {
      if (mounted) setFavorites(saved);
    }).catch(() => { /* The text fields remain available if favorites cannot be read. */ });
    return () => { mounted = false; };
  }, []);

  return <>
    <div className="form-group">
      <div className={styles.timeLabel}>
        <label htmlFor={timeId}>Time ({timezone})</label>
        {favorites.times.length > 0 && <button type="button" className="btn-link" ref={timesButton}
          disabled={disabled} aria-expanded={showTimes} aria-controls={timeId + '-favorites'}
          onClick={() => setShowTimes(open => !open)}>Use saved times</button>}
      </div>
      {favorites.times.length > 0 && <div id={timeId + '-favorites'} hidden={!showTimes} className={styles.times}>
        {favorites.times.map(saved => <button key={saved} type="button" className="btn-secondary" disabled={disabled}
          onClick={() => {
            onTimeChange(saved);
            setShowTimes(false);
            timesButton.current?.focus();
          }}>{formatDisplayTime(saved)}</button>)}
      </div>}
      <input id={timeId} type="time" value={time} disabled={disabled} aria-required="true"
        aria-invalid={errors?.time ? true : undefined} aria-describedby={errors?.time ? timeId + '-error' : undefined}
        onChange={event => onTimeChange(event.target.value)} />
      {errors?.time && <p id={timeId + '-error'} className="field-error" role="alert">{errors.time}</p>}
    </div>
    <FavoriteField id={idPrefix + 'coach'} name="coach" value={coach} onChange={onCoachChange}
      favorites={favorites.coaches} disabled={disabled} error={errors?.coach} />
    <FavoriteField id={idPrefix + 'location'} name="location" value={location} onChange={onLocationChange}
      favorites={favorites.locations} disabled={disabled} error={errors?.location} />
  </>;
}
