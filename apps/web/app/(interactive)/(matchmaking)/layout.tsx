import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';
import { WalletShell } from '@/wallet/WalletShell';

export const metadata = privateRouteMetadata;

/**
 * Matchmaking layout — no AppShell FloatingNav.
 * MatchmakingContent renders its own MatchmakingNav.
 *
 * WS lives at (interactive) level (commit UX U2): one socket above the route
 * groups — the per-group WsShell here dropped commitRequired on navigation.
 */
export default function MatchmakingLayout({ children }: { children: ReactNode }) {
  return <WalletShell>{children}</WalletShell>;
}
