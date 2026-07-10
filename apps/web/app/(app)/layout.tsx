import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { AppShell } from '@/shared/ui/AppShell';

export const metadata = privateRouteMetadata;

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
