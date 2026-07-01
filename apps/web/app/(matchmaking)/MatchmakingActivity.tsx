import { Activity } from 'react';
import type { ReactNode } from 'react';

interface MatchmakingActivityProps {
  active: boolean;
  children: ReactNode;
}

export function MatchmakingActivity({ active, children }: MatchmakingActivityProps) {
  return (
    <Activity mode={active ? 'visible' : 'hidden'}>
      {children}
    </Activity>
  );
}
