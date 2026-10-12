/**
 * derivePhase — pure function extracted from LiveMatchmaking.
 *
 * Maps WebSocket reducer state fields to a UI Phase value. Extracted to
 * enable unit testing and to reduce LiveMatchmaking.tsx below the 400-line
 * limit.
 *
 * Phase precedence (top wins):
 *   1. found   — activeDuelId (truthy) + post-match phase (always wins over
 *                stale timeout)
 *   2. confirming — sentinel (PENDING_TIMEOUT_CODE): match found, waiting for
 *                   on-chain confirmation
 *   3. error   — any real lastError present (server-reported error)
 *   4. matching — matchPhase is 'pending', on-chain creation in progress
 *   5. searching — default (searching / idle / null or any other value)
 */

import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import type { MatchPhase } from '@/ws/state/game-state';

export type Phase = 'searching' | 'matching' | 'confirming' | 'found' | 'error';

/** Client-only sentinel: the pending-async-creation timed out.
 * Not a WsErrorNumber — it is never sent by the server and only exists
 * in the LiveMatchmaking timeout guard (no wire format, no shared contract). */
export const PENDING_TIMEOUT_CODE = 'PENDING_TIMEOUT' as const;

const POST_MATCH_PHASES: ReadonlyArray<MatchPhase> = ['matched', 'resolving', 'resolved'];

export interface DerivePhaseInput {
  readonly lastError: WsErrorNumber | typeof PENDING_TIMEOUT_CODE | null;
  readonly activeDuelId: string | null;
  readonly matchPhase: MatchPhase;
}

export function derivePhase({ lastError, activeDuelId, matchPhase }: DerivePhaseInput): Phase {
  // Truthy guard: an empty or undefined duel id (e.g. a degraded match:found
  // payload) must never render "found" — that would navigate to a ghost duel.
  if (activeDuelId && POST_MATCH_PHASES.includes(matchPhase)) return 'found';
  if (lastError === PENDING_TIMEOUT_CODE) return 'confirming';
  if (lastError !== null) return 'error';
  if (matchPhase === 'pending') return 'matching';
  return 'searching';
}
