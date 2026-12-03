'use client';

import Link from '@/components/AppNavigation';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import DeleteItemButton from '@/components/DeleteItemButton';
import { clearAllData } from '@/lib/clear-all-data';
import { getLessonFavorites, maxLessonFavorites, saveLessonFavorites, type LessonFavorites } from '@/lib/lesson-favorites';
import { canRestoreSampleData, restoreSampleData } from '@/lib/seed';
import { safeReturn } from '@/lib/navigation';
import styles from './settings.module.css';

function favoriteRow(value: string) {
  return { id: crypto.randomUUID(), value };
}

const itemLabels = { coaches: 'Coach', locations: 'Location', times: 'Time' };

function FavoriteList({ list, initial }: { list: keyof LessonFavorites; initial: string[] }) {
  const label = itemLabels[list];
  const singular = label.toLowerCase();
  const title = 'Favorite ' + list;
  const [rows, setRows] = useState(() => initial.map(favoriteRow));
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const nextFocus = useRef('');
  const savingNow = useRef(false);

  useEffect(() => {
    if (nextFocus.current) {
      document.getElementById(nextFocus.current)?.focus();
      nextFocus.current = '';
    }
  }, [rows]);

  function edit(next: typeof rows) {
    setRows(next);
    setChanged(true);
    setNotice('');
    setError('');
  }

  async function save() {
    if (!changed || savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = await saveLessonFavorites(list, rows.map(row => row.value));
      setRows(saved.map(favoriteRow));
      setChanged(false);
      setNotice(title + ' saved.');
    } catch {
      setError('Could not save your favorite ' + list + '. Try again.');
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  }

  return <form aria-labelledby={list + '-title'} className={styles.list} onSubmit={event => { event.preventDefault(); void save(); }}>
    <h2 id={list + '-title'} className="section-title">{title}</h2>
    {rows.length > 0 && <ol className={styles.rows}>
      {rows.map((row, index) => <li className={styles.row} key={row.id}>
        <input id={row.id} type={list === 'times' ? 'time' : 'text'} aria-label={label + ' ' + (index + 1)}
          autoComplete="off" value={row.value} disabled={saving}
          onChange={event => edit(rows.map(item => item.id === row.id ? { ...item, value: event.target.value } : item))} />
        <button type="button" className="btn-link" aria-label={'Remove ' + singular + ' ' + (index + 1)} disabled={saving}
          onClick={() => {
            nextFocus.current = rows[index + 1]?.id || rows[index - 1]?.id || 'add-' + list;
            edit(rows.filter(item => item.id !== row.id));
          }}>Remove</button>
      </li>)}
    </ol>}
    <div className={styles.actions}>
      <button type="button" id={'add-' + list} className="btn-secondary" disabled={saving || rows.length >= maxLessonFavorites}
        onClick={() => {
          const row = favoriteRow('');
          nextFocus.current = row.id;
          edit([...rows, row]);
        }}>Add {singular}</button>
      <button type="submit" className="btn-primary" disabled={!changed || saving}>{saving ? 'Saving…' : 'Save ' + list}</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

function Settings() {
  const params = useSearchParams();
  const from = safeReturn(params.get('from'), '/calendar');
  const calendar = from.split(/[?#]/)[0] === '/calendar' ? from : '/calendar';
  const [favorites, setFavorites] = useState<LessonFavorites>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [canRestore, setCanRestore] = useState(false);
  const [sampleStatus, setSampleStatus] = useState<'idle' | 'adding' | 'added' | 'present' | 'error'>('idle');
  const [clearing, setClearing] = useState(false);

  async function addSamples() {
    setSampleStatus('adding');
    try {
      setSampleStatus(await restoreSampleData() ? 'added' : 'present');
      setCanRestore(false);
    } catch {
      setSampleStatus('error');
    }
  }

  useEffect(() => {
    let active = true;
    setFailed(false);
    Promise.all([getLessonFavorites(), canRestoreSampleData()]).then(([values, eligible]) => {
      if (active) {
        setFavorites(values);
        setCanRestore(eligible);
      }
    }).catch(() => { if (active) setFailed(true); });
    // Another tab may have already restored this batch of samples.
    function refreshEligibility() {
      canRestoreSampleData().then(eligible => { if (active) setCanRestore(eligible); })
        .catch(() => { /* Retry when Settings regains focus. */ });
    }
    window.addEventListener('focus', refreshEligibility);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshEligibility);
    };
  }, [attempt]);

  return <main className="page-content">
    <Link className="back-link" href={calendar}>Back to Calendar</Link>
    <h1 className="page-title">Settings</h1>
    <p>Save up to five favorites in each category to use when recording a lesson.</p>
    {favorites ? <>
      <FavoriteList list="coaches" initial={favorites.coaches} />
      <FavoriteList list="locations" initial={favorites.locations} />
      <FavoriteList list="times" initial={favorites.times} />
    </> : failed ? <>
      <p role="alert">Could not load your settings.</p>
      <button className="btn-link" onClick={() => setAttempt(n => n + 1)}>Try again</button>
    </> : <p role="status">Loading favorites…</p>}
    <div className={styles.clear}>
      <div className={styles.dataActions}>
        <DeleteItemButton label="Clear all data" text="Clear all data" title="Clear all data?" disabled={sampleStatus === 'adding' || clearing}
          confirmation="This permanently deletes all RallyNote lessons, notes, questions, answers, drafts, cancellation history, and favorite coaches, locations and times in this browser."
          onDelete={async () => {
            setClearing(true);
            setSampleStatus('idle');
            try {
              await clearAllData();
              window.location.replace('/calendar?cleared=1');
            } catch (error) {
              setClearing(false);
              throw error;
            }
          }} />
        {canRestore && <button type="button" className="clear-data-link" disabled={clearing || sampleStatus === 'adding'} onClick={addSamples}>
          {sampleStatus === 'adding' ? 'Adding sample data…' : 'Use sample data'}
        </button>}
      </div>
      {sampleStatus === 'added' && <p role="status">Sample data added.</p>}
      {sampleStatus === 'present' && <p role="status">Sample data is already available.</p>}
      {sampleStatus === 'error' && <p className="field-error" role="alert">Could not add the sample data. Try again.</p>}
    </div>
  </main>;
}

export default function SettingsPage() {
  return <Suspense fallback={<p className="page-content">Loading…</p>}><Settings /></Suspense>;
}
