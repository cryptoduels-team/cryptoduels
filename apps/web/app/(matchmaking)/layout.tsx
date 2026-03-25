import type { ReactNode } from 'react';

/**
 * Matchmaking layout — no AppShell FloatingNav.
 * MatchmakingContent renders its own MatchmakingNav.
 */
export default function MatchmakingLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
