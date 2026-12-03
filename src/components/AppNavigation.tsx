'use client';

import NextLink from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ComponentProps, type ReactNode } from 'react';
import { destinationLabel } from '@/lib/navigation-label';
import styles from './AppNavigation.module.css';

type Navigate = (href: string, action: () => void, scroll?: boolean) => void;
const Navigation = createContext<Navigate>((_, action) => action());
const VisibleDestination = createContext('');

function routeKey(pathname: string, search: URLSearchParams | { toString(): string }) {
  return pathname + (search.toString() ? '?' + search.toString() : '');
}

function framedScreen() {
  const screen = document.querySelector<HTMLElement>('.device-screen');
  return screen?.clientHeight ? screen : null;
}

let fallbackEntryCount = 0;

function historyEntryKey(): string {
  const browser = window as Window & { navigation?: { currentEntry?: { key: string } } };
  const key = browser.navigation?.currentEntry?.key ?? history.state?.rallyNoteScrollEntry;
  if (key) return key;
  const id = performance.timeOrigin + '-' + ++fallbackEntryCount;
  history.replaceState({ ...history.state, rallyNoteScrollEntry: id }, '');
  return id;
}

function restoreFrameScroll(screen: HTMLElement, top: number) {
  const events = new AbortController();
  const observer = new MutationObserver(apply);
  const frame = requestAnimationFrame(apply);
  function stop() {
    cancelAnimationFrame(frame);
    observer.disconnect();
    events.abort();
  }
  function apply() {
    screen.scrollTop = top;
    if (Math.abs(screen.scrollTop - top) <= 1) stop();
    // A journal page may still be waiting for IndexedDB to fill its contents.
    else observer.observe(screen, { childList: true, subtree: true });
  }
  for (const event of ['wheel', 'pointerdown', 'keydown']) {
    window.addEventListener(event, stop, { passive: true, signal: events.signal });
  }
  return stop;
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
  const entry = useRef('');
  const positions = useRef(new Map<string, number>());
  const nextScroll = useRef<{ route: string; top: number } | null>(null);
  const stopRestoring = useRef<(() => void) | undefined>(undefined);
  const target = historyTarget || (pending ? requested : '');
  const navigate = useCallback<Navigate>((href, action, scroll) => {
    const url = new URL(href, location.href);
    const route = routeKey(url.pathname, url.searchParams);
    const screen = framedScreen();
    stopRestoring.current?.();
    nextScroll.current = null;
    if (screen) {
      positions.current.set(historyEntryKey(), screen.scrollTop);
      if (route !== committed.current && (scroll === false || !url.hash)) {
        nextScroll.current = { route, top: scroll === false ? screen.scrollTop : 0 };
      }
    }
    setHistoryTarget('');
    setRequested(route);
    startTransition(action);
  }, []);
  const commit = useCallback((key: string) => {
    committed.current = key;
    const screen = framedScreen();
    if (screen) {
      entry.current = historyEntryKey();
      if (nextScroll.current?.route === key) {
        stopRestoring.current = restoreFrameScroll(screen, nextScroll.current.top);
      }
    }
    nextScroll.current = null;
    setHistoryTarget('');
  }, []);

  useEffect(() => {
    // Capture forms handle their own back-button guard before this listener.
    function pop() {
      const target = routeKey(location.pathname, new URLSearchParams(location.search));
      const screen = framedScreen();
      stopRestoring.current?.();
      nextScroll.current = null;
      if (screen) {
        const destinationEntry = historyEntryKey();
        if (entry.current && entry.current !== destinationEntry) positions.current.set(entry.current, screen.scrollTop);
        entry.current = destinationEntry;
        const saved = positions.current.get(entry.current);
        if (saved !== undefined || (!location.hash && target !== committed.current)) {
          if (target === committed.current) stopRestoring.current = restoreFrameScroll(screen, saved ?? 0);
          else nextScroll.current = { route: target, top: saved ?? 0 };
        }
      }
      setHistoryTarget(target === committed.current ? '' : target);
    }
    function restore() { setHistoryTarget(''); }
    window.addEventListener('popstate', pop);
    window.addEventListener('pageshow', restore);
    return () => {
      stopRestoring.current?.();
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
    push: (href: string, options?: Parameters<typeof router.push>[1]) => navigate(href, () => router.push(href, options), options?.scroll),
    replace: (href: string, options?: Parameters<typeof router.replace>[1]) => navigate(href, () => router.replace(href, options), options?.scroll),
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
