'use client';

import { useEffect } from 'react';
import './globals.css';
import PilotWordmark from '@/components/PilotWordmark';
import SchoolPhone, { SchoolPhoneContent } from '@/components/SchoolPhone.DO-NOT-MERGE';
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
        <SchoolPhone>
          <SchoolPhoneContent>
            <header className="app-masthead"><PilotWordmark /></header>
            <main className="page-content recovery-screen">
              <h1 className="page-title">Something went wrong</h1>
              <p>RallyNote couldn’t display this page.</p>
              <button type="button" className="btn-primary" onClick={() => retryFailedPage(error, reset)}>Try again</button>
              <a href="/" className="btn-secondary">Go to home</a>
            </main>
          </SchoolPhoneContent>
        </SchoolPhone>
      </body>
    </html>
  );
}
