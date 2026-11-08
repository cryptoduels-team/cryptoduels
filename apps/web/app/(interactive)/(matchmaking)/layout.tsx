import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { WalletShell } from '@/wallet/WalletShell';
import { WsShell } from '@/ws/WsShell';

export const metadata = privateRouteMetadata;

/**
 * Matchmaking layout — no AppShell FloatingNav.
 * MatchmakingContent renders its own MatchmakingNav.
 */
export default function MatchmakingLayout({ children }: { children: ReactNode }) {
  return (
    <WalletShell>
      <WsShell>{children}</WsShell>
    </WalletShell>
  );
}
