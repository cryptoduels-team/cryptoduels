import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';

export const metadata = privateRouteMetadata;

/**
 * Matchmaking layout — no AppShell FloatingNav.
 * MatchmakingContent renders its own MatchmakingNav.
 *
 * WalletShell lives at (interactive) level now (one session above both
 * route groups — E2E-defect fix 2026-11-23): WS must sit INSIDE it.
 */
export default function MatchmakingLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
