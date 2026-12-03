'use client';

import NextLink from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ComponentProps, type ReactNode } from 'react';
import { destinationLabel } from '@/lib/navigation-label';
import styles from './AppNavigation.module.css';

type Navigate = (href: string, action: () => void) => void;
const Navigation = createContext<Navigate>((_, action) => action());
const VisibleDestination = createContext('');

function routeKey(pathname: string, search: URLSearchParams | { toString(): string }) {
  return pathname + (search.toString() ? '?' + search.toString() : '');
}

function CommitObserver({ commit }: { commit: (key: string) => void }) {
  const pathname = usePathname();
  const search = useSearchParams();
  useLayoutEffect(() => { commit(routeKey(pathname, search)); }, [pathname, search, commit]);
  return null;
}

export function AppNavigation({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [requested, setRequested] = useState('');
  const [historyTarget, setHistoryTarget] = useState('');
  const [showProgress, setShowProgress] = useState(false);
  const committed = useRef('');
  const target = historyTarget || (pending ? requested : '');
  const navigate = useCallback<Navigate>((href, action) => {
    const url = new URL(href, location.href);
    setHistoryTarget('');
    setRequested(routeKey(url.pathname, url.searchParams));
    startTransition(action);
  }, []);
  const commit = useCallback((key: string) => {
    committed.current = key;
    setHistoryTarget('');
  }, []);

  useEffect(() => {
    // Capture forms handle their own back-button guard before this listener.
    function pop() {
      const target = routeKey(location.pathname, new URLSearchParams(location.search));
      setHistoryTarget(target === committed.current ? '' : target);
    }
    function restore() { setHistoryTarget(''); }
    window.addEventListener('popstate', pop);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('popstate', pop);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  useEffect(() => {
    // Cached routes can commit in the same frame. Avoid blinking a loader for those.
    if (!target || target === committed.current) { setShowProgress(false); return; }
    const timer = setTimeout(() => setShowProgress(true), 90);
    return () => clearTimeout(timer);
  }, [target]);
  const display = showProgress && target !== committed.current ? target : '';
  return <Navigation.Provider value={navigate}><VisibleDestination.Provider value={display}>
    <Suspense fallback={null}><CommitObserver commit={commit} /></Suspense>
    {children}
  </VisibleDestination.Provider></Navigation.Provider>;
}

export function NavigationContent({ children }: { children: ReactNode }) {
  const target = useContext(VisibleDestination);
  return <>
    <div className={styles.content} inert={!!target} aria-hidden={target ? true : undefined}>{children}</div>
    {target && <div className={styles.progress} role="status" data-navigation-pending="">
      Opening {destinationLabel(target)}…
    </div>}
  </>;
}

export function useNavigationPathname() {
  const pathname = usePathname();
  const target = useContext(VisibleDestination);
  return target ? target.split('?')[0] : pathname;
}

export function useAppRouter() {
  const router = useRouter();
  const navigate = useContext(Navigation);
  return useMemo(() => ({
    ...router,
    push: (href: string, options?: Parameters<typeof router.push>[1]) => navigate(href, () => router.push(href, options)),
    replace: (href: string, options?: Parameters<typeof router.replace>[1]) => navigate(href, () => router.replace(href, options)),
  }), [router, navigate]);
}

export default function Link({ href, replace, scroll, onNavigate, ...props }: ComponentProps<typeof NextLink>) {
  const router = useAppRouter();
  return <NextLink {...props} href={href} replace={replace} scroll={scroll} onNavigate={event => {
    let cancelled = false;
    onNavigate?.({ preventDefault() { cancelled = true; event.preventDefault(); } });
    if (cancelled || typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//')) return;
    event.preventDefault();
    (replace ? router.replace : router.push)(href, { scroll });
  }} />;
}
