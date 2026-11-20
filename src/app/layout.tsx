import type { Metadata } from 'next';
import './globals.css';
import './note-pilot.css';
import StorageGate from '@/components/StorageGate';
import BottomNav from '@/components/BottomNav';
import PilotWordmark from '@/components/PilotWordmark';
import SchoolPhone, { SchoolPhoneContent } from '@/components/SchoolPhone.DO-NOT-MERGE';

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
        <SchoolPhone>
          <StorageGate>
            <SchoolPhoneContent>
              <header className="app-masthead"><PilotWordmark /></header>
              {children}
            </SchoolPhoneContent>
            <BottomNav />
          </StorageGate>
        </SchoolPhone>
      </body>
    </html>
  );
}
