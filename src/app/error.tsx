'use client';

import { useEffect } from 'react';
import { retryFailedPage } from '@/lib/navigation';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to console only — no private data, no external service
    console.error('[RallyNote error]', error.digest ?? 'no digest');
  }, [error]);

  return (
    <main className="page-content recovery-screen">
      <h1 className="page-title">Something went wrong</h1>
      <p className="error-text">
        RallyNote couldn’t display this page.
      </p>
      <button type="button" className="btn-primary" onClick={() => retryFailedPage(error, reset)}>
        Try again
      </button>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Recover with a fresh document even when the client router has failed. */}
      <a href="/" className="btn-secondary">
        Go to home
      </a>
    </main>
  );
}
