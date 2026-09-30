/**
 * derivePhase — pure function extracted from LiveMatchmaking.
 *
 * Maps WebSocket reducer state fields to a UI Phase value. Extracted to
 * enable unit testing and to reduce LiveMatchmaking.tsx below the 400-line
 * limit.
 *
 * Phase precedence (top wins):
 *   1. found   — activeDuelId (truthy) + post-match phase (always wins over stale timeout)
 *   2. error   — any lastError present (only when no live duel id)
 *   3. matching — matchPhase is 'pending', on-chain creation in progress
 *   4. searching — default (searching / idle / null or any other value)
 */

import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import type { MatchPhase } from '@/ws/state/game-state';

export type Phase = 'searching' | 'matching' | 'found' | 'error';

const POST_MATCH_PHASES: ReadonlyArray<MatchPhase> = ['matched', 'resolving', 'resolved'];

export interface DerivePhaseInput {
  readonly lastError: WsErrorNumber | null;
  readonly activeDuelId: string | null;
  readonly matchPhase: MatchPhase;
}

export function derivePhase({ lastError, activeDuelId, matchPhase }: DerivePhaseInput): Phase {
  // Truthy guard: an empty or undefined duel id (e.g. a degraded match:found
  // payload) must never render "found" — that would navigate to a ghost duel.
  if (activeDuelId && POST_MATCH_PHASES.includes(matchPhase)) return 'found';
  if (lastError !== null) return 'error';
  if (matchPhase === 'pending') return 'matching';
  return 'searching';
}
