import Link from '@/components/AppNavigation';

export default function PilotWordmark() {
  return <Link href="/calendar" aria-label="RallyNote Calendar" className="pilot-wordmark">
    <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(38 16 16)">
        <path d="M12.5 22 5.4 6.5l3.5-2.3 3.4 1.2L16 2.7l3.7 2.7 3.4-1.2 3.5 2.3L19.5 22Z" />
        <path d="m12.3 5.4 2.4 16.1m5-16.1-2.4 16.1M9.6 16h12.8" />
        <path fill="currentColor" d="M12.5 23.8h7v2a3.5 3.5 0 0 1-7 0Z" />
      </g>
    </svg>
    RallyNote
  </Link>;
}
