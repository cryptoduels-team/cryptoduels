/**
 * Ack disposition for the DeliveryManager's exactly-once contract.
 *
 * The server retries critical messages (match:found, duel:resolved, chess/pong
 * game_start, …) until the client acks. The client must ack ONLY when the
 * message was actually consumed — acking a message the reducer DEFERRED would
 * neutralise the retry and lose it.
 *
 * The reducer drops a message (returns the same reference) for three
 * semantically distinct reasons; only one warrants withholding the ack:
 *  - APPLIED   (next !== prev): state advanced → ACK.
 *  - ABSORBED  (next === prev — idempotent duplicate, monotonic, or stale): the
 *    reducer deliberately ignored it; a retry would be wrong → ACK.
 *  - DEFERRED  (next === prev — valid but too early): a chess/pong game_start
 *    that arrived before the client reached `matched` → withhold ACK so the
 *    server retries until the client is matched and buffers it. Without this,
 *    the on-receipt auto-ack lost the game_start → frozen game, escrowed funds.
 *
 * Only a game_start dropped in a PRE-MATCH phase for a not-already-resolved duel
 * is DEFERRED. Dropped while matched-for-another-duel, in a post-match phase, or
 * for the just-resolved duel (replay) → stale → ABSORBED → ACK.
 *
 * @security Mirrors the chess/pong `game_start` guards in game-reducer.ts
 *   (`matchPhase !== 'matched' || activeDuelId !== duelId`). If those guards
 *   change, revisit this classifier — kept in lockstep, like the
 *   INV-StaleAbsorbing property-test oracle.
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import type { GameState, MatchPhase } from '@/ws/state/game-state';

/** Phases before the client is `matched` — a game_start here is "too early". */
const PRE_MATCH_PHASES: ReadonlySet<MatchPhase> = new Set<MatchPhase>([
  'idle',
  'searching',
  'offered',
  'pending',
]);

/**
 * Returns `true` when the ack for `msg` must be WITHHELD (DEFERRED) so the
 * DeliveryManager retries. Returns `false` for APPLIED and ABSORBED — both ack.
 */
export function shouldDeferAck(prev: GameState, msg: ServerMessage, next: GameState): boolean {
  if (next !== prev) return false; // APPLIED — state advanced.
  if (msg.type !== 'chess:game_start' && msg.type !== 'pong:game_start') return false;
  // Runtime guard: a game_start whose duelId is missing or empty (malformed
  // payload — the static type says string, but the wire can lie) can never be
  // buffered against a real duel, so deferring it would have the server retry
  // forever. Absorb (ack) it instead.
  const { duelId } = msg.payload;
  if (typeof duelId !== 'string' || duelId.length === 0) return false;
  // game_start dropped (next === prev): DEFER only if the client is pre-match
  // for a duel it has not already resolved. Otherwise it is stale → ABSORBED.
  return PRE_MATCH_PHASES.has(prev.matchPhase) && duelId !== prev.lastDuelId;
}
