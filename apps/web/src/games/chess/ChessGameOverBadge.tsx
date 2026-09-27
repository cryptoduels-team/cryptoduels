'use client';

import { m } from 'motion/react';
import type { ChessGameOverReason } from '@/games/chess/chess-game-reducer';
import { spring } from '@/shared/lib/motion';

/** Game-over reason → user-facing label (Spanish RAE). */
const REASON_LABEL: Record<ChessGameOverReason, string> = {
  checkmate: 'Jaque mate',
  timeout: 'Tiempo agotado',
  resign: 'Rendición',
  draw: 'Tablas (VRF decide)',
  stalemate: 'Ahogado (VRF decide)',
};

interface ChessGameOverBadgeProps {
  reason: ChessGameOverReason | null;
}

/**
 * Game-over badge shown below the chessboard once the duel ends.
 * Extracted from ChessGame to keep the host component under the
 * react-doctor `no-giant-component` threshold.
 */
export function ChessGameOverBadge({ reason }: ChessGameOverBadgeProps) {
  return (
    <m.div
      key="game-over"
      role="status"
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={spring.bouncy}
      className="rounded-lg border border-accent px-4 py-2 text-center"
    >
      {reason && <p className="text-sm font-bold text-accent">{REASON_LABEL[reason]}</p>}
    </m.div>
  );
}
