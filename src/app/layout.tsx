import type { Metadata } from 'next';
import './globals.css';
import StorageGate from '@/components/StorageGate';
import BottomNav from '@/components/BottomNav';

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
        <StorageGate>{children}<BottomNav /></StorageGate>
      </body>
    </html>
  );
}
