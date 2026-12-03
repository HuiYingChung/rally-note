import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export function pageMetadata(title: string): Metadata {
  return { title: { absolute: title + ' | RallyNote' } };
}

export default function RouteLayout({ children }: { children: ReactNode }) {
  return children;
}
