'use client';

import { m } from 'motion/react';
import type { GameResult } from '@/games/types';
import { spring } from '@/shared/lib/motion';

interface PongResultBadgeProps {
  pendingResult: GameResult | null;
  /** Intentionally widened to `string` (native review advisory): this is a
   *  display-only, case-insensitive comparison against winnerId — no funds
   *  or authority decision happens here, and callers may pass RNS-resolved
   *  display forms. The typed `0x${string}` contract lives in PongGameProps. */
  playerAddress: string;
}

/**
 * Victory / defeat badge shown when the duel ends. Reads pendingResult
 * to decide the label.
 */
export function PongResultBadge({ pendingResult, playerAddress }: PongResultBadgeProps) {
  // Case-insensitive compare: wallet (EIP-55) vs duel-state (lowercased).
  // See build-duel-result.ts for the precedent.
  const isVictory = pendingResult?.winnerId.toLowerCase() === playerAddress.toLowerCase();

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
