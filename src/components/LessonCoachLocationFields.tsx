'use client';

import { useEffect, useState } from 'react';
import { getLessonFavorites, type LessonFavorites } from '@/lib/lesson-favorites';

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
  const [manual, setManual] = useState(false);
  const label = name === 'coach' ? 'Coach' : 'Location';
  const hasOptions = favorites.length > 0;
  const useCustom = manual || (value !== '' && !favorites.includes(value));
  const inputId = hasOptions ? id + '-custom' : id;
  const describedBy = error ? id + '-error' : undefined;

  return <div className="form-group">
    <label htmlFor={id}>{label}</label>
    {hasOptions && <select id={id} disabled={disabled} aria-required="true" aria-describedby={describedBy}
      value={useCustom ? 'custom' : value ? 'favorite:' + value : ''}
      onChange={event => {
        const choice = event.target.value;
        setManual(choice === 'custom');
        if (choice !== 'custom') onChange(choice.slice('favorite:'.length));
      }}>
      <option value="" disabled>Choose a {name}</option>
      {favorites.map(favorite => <option key={favorite} value={'favorite:' + favorite}>{favorite}</option>)}
      <option value="custom">Enter another {name}</option>
    </select>}
    {hasOptions && useCustom && <label htmlFor={inputId}>{label} name</label>}
    {(!hasOptions || useCustom) && <input id={inputId} type="text" value={value} disabled={disabled}
      aria-required="true" aria-describedby={describedBy} placeholder={name === 'coach' ? 'Coach name' : 'Court / venue'}
      onFocus={() => { if (!hasOptions) setManual(true); }}
      onChange={event => { setManual(true); onChange(event.target.value); }} />}
    {error && <p id={describedBy} className="field-error" role="alert">{error}</p>}
  </div>;
}

export default function LessonCoachLocationFields({ coach, location, onCoachChange, onLocationChange,
  idPrefix = '', disabled, errors }: {
  coach: string;
  location: string;
  onCoachChange: (value: string) => void;
  onLocationChange: (value: string) => void;
  idPrefix?: string;
  disabled?: boolean;
  errors?: Partial<Record<FieldName, string>>;
}) {
  const [favorites, setFavorites] = useState<LessonFavorites>({ coaches: [], locations: [] });
  useEffect(() => {
    let mounted = true;
    getLessonFavorites().then(saved => {
      if (mounted) setFavorites(saved);
    }).catch(() => { /* The text fields remain available if favorites cannot be read. */ });
    return () => { mounted = false; };
  }, []);

  return <>
    <FavoriteField id={idPrefix + 'coach'} name="coach" value={coach} onChange={onCoachChange}
      favorites={favorites.coaches} disabled={disabled} error={errors?.coach} />
    <FavoriteField id={idPrefix + 'location'} name="location" value={location} onChange={onLocationChange}
      favorites={favorites.locations} disabled={disabled} error={errors?.location} />
  </>;
}
