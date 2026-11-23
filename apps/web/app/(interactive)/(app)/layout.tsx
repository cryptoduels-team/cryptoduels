import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { AppShell } from '@/shared/ui/AppShell';
import { WalletShell } from '@/wallet/WalletShell';

export const metadata = privateRouteMetadata;

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WalletShell>
      {/* WS lives at (interactive) level (commit UX U2): one socket above the
          route groups — a per-group mount dropped commitRequired on navigation. */}
      <AppShell>{children}</AppShell>
    </WalletShell>
  );
}
