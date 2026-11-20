'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import SchoolStatusBar from './SchoolStatusBar.DO-NOT-MERGE';
import styles from './SchoolPhone.DO-NOT-MERGE.module.css';

export function SchoolPhoneContent({ children }: { children: ReactNode }) {
  const scrollArea = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    scrollArea.current?.scrollTo(0, 0);
  }, [pathname]);

  return <div ref={scrollArea} className={styles.content} data-school-scroll>{children}</div>;
}

export default function SchoolPhone({ children }: { children: ReactNode }) {
  return (
    <div className={styles.stage}>
      <div className={styles.phone} data-school-phone>
        <div className={styles.screen}>
          <SchoolStatusBar />
          {children}
          <div className={styles.chin} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
