'use client';
import Link, { useNavigationPathname } from '@/components/AppNavigation';

const tabs = [
  { href: '/calendar', label: 'Calendar', path: 'M4 6h16v14H4z M8 3v5m8-5v5M4 10h16' },
  { href: '/records', label: 'Lessons', path: 'M3 20h18M5 16v-4m6 4V4m6 12V8' },
  { href: '/notes', label: 'Notes', path: 'M6 3.5h13V21H6z M4 7h4m-4 5h4m-4 5h4m2-10h6m-6 4h6' },
  { href: '/questions', label: 'My Questions',
    path: 'M20.5 10.5a7 7 0 0 1-7 7H9l-5.5 3v-6a7 7 0 0 1-1-4 7 7 0 0 1 7-7h4a7 7 0 0 1 7 7Z M7 10.5h.01m4.49 0h.01m4.49 0h.01' },
];

export default function BottomNav() {
  const pathname = useNavigationPathname();

  if (/^\/(?:notes\/new|questions\/new|lessons\/(?:new|[^/]+\/(?:cancel|reschedule)))\/?$/.test(pathname)) return null;

  function isActive(href: string) {
    if (href === '/calendar') return pathname === '/calendar' || pathname === '/';
    if (href === '/notes' && pathname.startsWith('/topics/')) return true;
    if (href === '/records' && pathname.startsWith('/lessons/')) return true;
    return pathname.startsWith(href);
  }

  return (
    <nav className="tab-bar" aria-label="Main navigation">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`tab-item${isActive(tab.href) ? ' active' : ''}`}
          aria-current={isActive(tab.href) ? 'page' : undefined}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={tab.path} />
          </svg>
          <span>{tab.label}</span>
        </Link>
      ))}
    </nav>
  );
}
