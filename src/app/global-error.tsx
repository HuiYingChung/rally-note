'use client';

import { useEffect } from 'react';
import './globals.css';
import PilotWordmark from '@/components/PilotWordmark';
import DeviceFrame from '@/components/DeviceFrame';
import { retryFailedPage } from '@/lib/navigation';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[RallyNote global error]', error.digest ?? 'no digest');
  }, [error]);

  return (
    <html lang="en">
      <body>
        <DeviceFrame>
          <header className="app-masthead"><PilotWordmark /></header>
          <main className="page-content recovery-screen">
            <h1 className="page-title">Something went wrong</h1>
            <p className="error-text">RallyNote couldn’t display this page.</p>
            <button type="button" className="btn-primary" onClick={() => retryFailedPage(error, reset)}>Try again</button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- This recovery link must work independently of the failed app shell. */}
            <a href="/" className="btn-secondary">Go to home</a>
          </main>
        </DeviceFrame>
      </body>
    </html>
  );
}
