/**
 * Disconnect / reconnect bookkeeping for Pong duels.
 *
 * Extracted from `game-manager.ts` to keep that file under the 400 LoC
 * convention. These functions mutate the passed-in state and socket refs
 * in place. The forfeit *action* (`setTimeout` / `endGame`) stays in
 * game-manager.ts so there is no circular dependency.
 *
 * Lifecycle:
 *   1. `handleDisconnect` — WS socket drops → freeze paddle.
 *   2. `handleReconnect`  — WS re-attach → thaw paddle.
 *
 * Grace period and forfeit timer arming: `game-manager.ts::armForfeitTimer`.
 */

import { logger } from '../../logger.js';
import type { PongGame } from './types.js';

/** Single `setTimeout` handle per disconnected player. */
export interface ForfeitTimer {
  readonly duelId: bigint;
  readonly slot: 1 | 2;
  readonly handle: ReturnType<typeof setTimeout>;
}

/**
 * Mark a player as disconnected — paddle freezes, ball continues.
 *
 * Mutates `disconnectedSince`, `disconnectedSlot`, and `p{1,2}Ws` in place.
 * Returns the slot number so the caller can arm the grace timer.
 *
 * @param game  — the active game (mutates fields in place).
 * @param address — the disconnected player's address.
 * @param nowNs   — `process.hrtime.bigint()` capture at drop time.
 * @returns the disconnected slot (`1` | `2`), or `null` if the game is a bot
 *          game (bots skip the grace path — REQ-W8).
 */
export function handleDisconnect(
  game: PongGame,
  address: `0x${string}`,
  nowNs: bigint,
): 1 | 2 | null {
  if (game.state.isBot) return null; // Bot games skip grace path (REQ-W8).

  const slot: 1 | 2 = address === game.state.p1Address ? 1 : 2;
  game.state.disconnectedSince = nowNs;
  game.state.disconnectedSlot = slot;
  if (slot === 1) game.p1Ws = null;
  else game.p2Ws = null;

  logger.info('pong:opponent_disconnected', {
    duelId: game.state.duelId,
    playerSlot: slot,
  });

  return slot;
}

/**
 * Reattach a reconnecting socket. Thaws the paddle and logs the reconnect.
 *
 * Mutates `disconnectedSince`, `disconnectedSlot`, and `p{1,2}Ws` in place.
 * The caller must clear the grace timer separately (see game-manager.ts).
 *
 * @param game  — the active game (mutates fields in place).
 * @param address — the reconnecting player's address.
 * @param ws      — the fresh WebSocket ref.
 * @returns the player slot (`1` | `2`).
 */
export function handleReconnect(
  game: PongGame,
  address: `0x${string}`,
  ws: NonNullable<PongGame['p1Ws']>,
): 1 | 2 {
  const slot: 1 | 2 = address === game.state.p1Address ? 1 : 2;
  game.state.disconnectedSince = null;
  game.state.disconnectedSlot = null;
  if (slot === 1) game.p1Ws = ws;
  else game.p2Ws = ws;

  logger.info('pong:opponent_reconnected', {
    duelId: game.state.duelId,
    playerSlot: slot,
  });

  return slot;
}
