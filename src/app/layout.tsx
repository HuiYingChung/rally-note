import type { Metadata } from 'next';
import './globals.css';
import './note-pilot.css';
import StorageGate from '@/components/StorageGate';
import BottomNav from '@/components/BottomNav';
import PilotWordmark from '@/components/PilotWordmark';
import { AppNavigation, NavigationContent } from '@/components/AppNavigation';

export const metadata: Metadata = {
  title: 'RallyNote',
  description: 'Badminton lesson journal',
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
          <header className="app-masthead"><PilotWordmark /></header>
          <StorageGate><NavigationContent>{children}</NavigationContent><BottomNav /></StorageGate>
        </AppNavigation>
      </body>
    </html>
  );
}
