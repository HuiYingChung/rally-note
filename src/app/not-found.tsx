import Link from '@/components/AppNavigation';
import { pageMetadata } from '@/components/RouteLayout';

export const metadata = pageMetadata('Page Not Found');

export default function NotFound() {
  return (
    <main className="page-content recovery-screen">
      <h1 className="page-title">Page not found</h1>
      <p className="error-text">
        This address doesn&rsquo;t match any page in RallyNote.
      </p>
      <Link href="/notes" className="btn-primary">
        Back to my notes
      </Link>
    </main>
  );
}
