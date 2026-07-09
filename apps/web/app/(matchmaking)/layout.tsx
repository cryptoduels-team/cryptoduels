import type { ReactNode } from 'react';
import { privateRouteMetadata } from '@/shared/lib/site-metadata';

export const metadata = privateRouteMetadata;

/**
 * Matchmaking layout — no AppShell FloatingNav.
 * MatchmakingContent renders its own MatchmakingNav.
 */
export default function MatchmakingLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
