'use client';

import { useEffect, useState } from 'react';
import styles from './SchoolPhone.DO-NOT-MERGE.module.css';

export default function SchoolStatusBar() {
  const [instant, setInstant] = useState<Date | null>(null);

  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const current = new Date();
      setInstant(current);
      timer = window.setTimeout(refresh, 60000 - current.getTime() % 60000);
    }

    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const localTime = instant && instant.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return (
    <div className={styles.statusBar}>
      <time className={styles.statusTime} dateTime={instant?.toISOString()}>{localTime}</time>
      <span className={styles.cameraIsland} aria-hidden="true" />
      <span className={styles.statusIcons} aria-hidden="true">
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
          <rect x="0" y="8" width="2.8" height="4" rx=".6" />
          <rect x="4.2" y="6" width="2.8" height="6" rx=".6" />
          <rect x="8.4" y="3" width="2.8" height="9" rx=".6" />
          <rect x="12.6" width="2.8" height="12" rx=".6" />
        </svg>
        <svg width="15" height="12" viewBox="0 0 16 13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M1 4a10.2 10.2 0 0 1 14 0M3.6 7a6.6 6.6 0 0 1 8.8 0M6.3 10a2.6 2.6 0 0 1 3.4 0" />
        </svg>
        <svg width="24" height="12" viewBox="0 0 24 12" fill="currentColor">
          <rect x=".6" y="1.1" width="20" height="9.8" rx="2.5" fill="none" stroke="currentColor" />
          <rect x="2.5" y="3" width="16.2" height="6" rx="1" />
          <path d="M22 4a2.2 2.2 0 0 1 0 4Z" />
        </svg>
      </span>
    </div>
  );
}
