'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  { href: '/calendar', label: 'Calendar', icon: '📅' },
  { href: '/notes', label: 'Notes', icon: '📝' },
  { href: '/records', label: 'Records', icon: '📋' },
  { href: '/questions', label: 'Questions', icon: '❓' },
];

export default function BottomNav() {
  const pathname = usePathname();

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
          <span className="tab-icon" aria-hidden="true">{tab.icon}</span>
          <span>{tab.label}</span>
        </Link>
      ))}
    </nav>
  );
}
