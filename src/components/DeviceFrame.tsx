import type { ReactNode } from 'react';
import DeviceStatusBar from '@/components/DeviceStatusBar';

export default function DeviceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="device-frame">
      <DeviceStatusBar />
      <div className="device-screen">{children}</div>
    </div>
  );
}
