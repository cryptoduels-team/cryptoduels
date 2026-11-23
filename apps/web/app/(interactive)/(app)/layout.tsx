import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { AppShell } from '@/shared/ui/AppShell';

export const metadata = privateRouteMetadata;

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    // WalletShell lives at (interactive) level now (one session above both
    // route groups — E2E-defect fix 2026-11-23): WS must sit INSIDE it.
    <AppShell>{children}</AppShell>
  );
}
