import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { AppShell } from '@/shared/ui/AppShell';
import { WalletShell } from '@/wallet/WalletShell';
import { WsShell } from '@/ws/WsShell';

export const metadata = privateRouteMetadata;

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WalletShell>
      <WsShell>
        <AppShell>{children}</AppShell>
      </WsShell>
    </WalletShell>
  );
}
