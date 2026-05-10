'use client';

import { m } from 'framer-motion';
import type { GameResult } from '@/games/types';
import { spring } from '@/shared/lib/motion';

interface PongResultBadgeProps {
  pendingResult: GameResult | null;
  playerAddress: string;
}

/**
 * Victory / defeat badge shown when the duel ends. Reads pendingResult
 * to decide the label.
 */
export function PongResultBadge({ pendingResult, playerAddress }: PongResultBadgeProps) {
  const isVictory = pendingResult?.winnerId === playerAddress;

  return (
    <m.p
      key="result"
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={spring.bouncy}
      className="font-display text-lg font-bold text-accent"
    >
      {isVictory ? '¡Victoria!' : 'Derrota'}
    </m.p>
  );
}
