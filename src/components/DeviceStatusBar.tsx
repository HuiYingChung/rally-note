'use client';

import { useEffect, useRef, useState } from 'react';

export default function DeviceStatusBar() {
  const bar = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      if (document.hidden || !bar.current?.getClientRects().length) return;
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(update, 60_000 - (current.getTime() % 60_000));
    }
    update();
    const observer = new ResizeObserver(update);
    if (bar.current) observer.observe(bar.current);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, []);

  return (
    <div ref={bar} className="device-status" aria-hidden="true">
      <time dateTime={now?.toISOString()}>
        {now?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
      </time>
      <div className="device-indicators">
        <svg data-indicator="wifi" width="17" height="14" viewBox="0 0 18 14" fill="none">
          <path d="M1.4 4.3a11.7 11.7 0 0 1 15.2 0M4.2 7.2a7.4 7.4 0 0 1 9.6 0M7 10.1a3.1 3.1 0 0 1 4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="9" cy="12.3" r="1.1" fill="currentColor" />
        </svg>
        <svg data-indicator="battery" width="25" height="13" viewBox="0 0 26 14" fill="none">
          <rect x=".8" y="1.5" width="21.7" height="11" rx="3" stroke="currentColor" strokeWidth="1.3" />
          <rect x="3" y="3.6" width="14.8" height="6.8" rx="1.2" fill="currentColor" />
          <path d="M24.2 4.7a2.5 2.5 0 0 1 0 4.6z" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
}
