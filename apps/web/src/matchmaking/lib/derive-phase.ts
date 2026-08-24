/**
 * derivePhase — pure function extracted from LiveMatchmaking.
 *
 * Maps WebSocket reducer state fields to a UI Phase value. Extracted to
 * enable unit testing and to reduce LiveMatchmaking.tsx below the 400-line
 * limit.
 *
 * Phase precedence (top wins):
 *   1. error   — any lastError present
 *   2. found   — activeDuelId + post-match phase (matched/resolving/resolved)
 *   3. matching — match:pending received, on-chain creation in progress
 *   4. searching — default (searching / idle / unknown)
 */

import type { MatchPhase } from '@/ws/state/game-state';

export type Phase = 'searching' | 'matching' | 'found' | 'error';

const POST_MATCH_PHASES: ReadonlyArray<MatchPhase> = ['matched', 'resolving', 'resolved'];

export interface DerivePhaseInput {
  readonly lastError: string | null;
  readonly activeDuelId: string | null;
  readonly matchPhase: MatchPhase;
}

export function derivePhase({ lastError, activeDuelId, matchPhase }: DerivePhaseInput): Phase {
  if (lastError !== null) return 'error';
  if (activeDuelId !== null && POST_MATCH_PHASES.includes(matchPhase)) return 'found';
  if (matchPhase === 'pending') return 'matching';
  return 'searching';
}
