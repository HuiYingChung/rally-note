import type { Metadata } from 'next';
import './globals.css';
import './note-pilot.css';
import StorageGate from '@/components/StorageGate';
import BottomNav from '@/components/BottomNav';
import DeviceFrame from '@/components/DeviceFrame';
import PilotWordmark from '@/components/PilotWordmark';
import { AppNavigation, NavigationContent } from '@/components/AppNavigation';
import WebAnalytics from '@/components/WebAnalytics';

export const metadata: Metadata = {
  title: 'RallyNote',
  description: 'Badminton lesson journal',
  referrer: 'strict-origin',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AppNavigation>
          <DeviceFrame>
            <header className="app-masthead"><PilotWordmark /></header>
            <StorageGate><NavigationContent>{children}</NavigationContent><BottomNav /></StorageGate>
          </DeviceFrame>
        </AppNavigation>
        {process.env.VERCEL_ENV === 'production' && <WebAnalytics />}
      </body>
    </html>
  );
}
