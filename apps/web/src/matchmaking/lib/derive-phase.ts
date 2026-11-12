/**
 * derivePhase — pure function extracted from LiveMatchmaking.
 *
 * Maps WebSocket reducer state fields to a UI Phase value. Extracted to
 * enable unit testing and to reduce LiveMatchmaking.tsx below the 400-line
 * limit.
 *
 * Phase precedence (top wins):
 *   1. cancelled — duel force-cancelled on-chain (expired or emergency)
 *   2. found     — activeDuelId (truthy) + post-match phase (always wins over
 *                stale timeout)
 *   3. confirming — sentinel (PENDING_TIMEOUT_CODE): match found, waiting for
 *                   on-chain confirmation
 *   4. error     — any real lastError present (server-reported error)
 *   5. matching  — matchPhase is 'pending', on-chain creation in progress
 *   6. searching — default (searching / idle / null or any other value)
 */

import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import type { MatchPhase } from '@/ws/state/game-state';

export type Phase = 'searching' | 'matching' | 'confirming' | 'found' | 'error' | 'cancelled';

/** Client-only sentinel: the pending-async-creation timed out.
 * Not a WsErrorNumber — it is never sent by the server and only exists
 * in the LiveMatchmaking timeout guard (no wire format, no shared contract). */
export const PENDING_TIMEOUT_CODE = 'PENDING_TIMEOUT' as const;

const POST_MATCH_PHASES: ReadonlyArray<MatchPhase> = ['matched', 'resolving', 'resolved'];

export interface DerivePhaseInput {
  readonly lastError: WsErrorNumber | typeof PENDING_TIMEOUT_CODE | null;
  readonly activeDuelId: string | null;
  readonly matchPhase: MatchPhase;
  /** Set by the WS reducer when the duel was force-cancelled on-chain. */
  readonly forceCancelledDuelId?: string | null;
}

export function derivePhase({
  lastError,
  activeDuelId,
  matchPhase,
  forceCancelledDuelId,
}: DerivePhaseInput): Phase {
  // Force-cancelled duel: terminal state — show the real outcome, not
  // "searching" or any intermediate phase (ADR-0033, S4).
  if (forceCancelledDuelId) return 'cancelled';
  // Truthy guard: an empty or undefined duel id (e.g. a degraded match:found
  // payload) must never render "found" — that would navigate to a ghost duel.
  if (activeDuelId && POST_MATCH_PHASES.includes(matchPhase)) return 'found';
  if (lastError === PENDING_TIMEOUT_CODE) return 'confirming';
  if (lastError !== null) return 'error';
  if (matchPhase === 'pending') return 'matching';
  return 'searching';
}
