/**
 * Disconnect / reconnect bookkeeping for Pong duels.
 *
 * Extracted from `game-manager.ts` to keep that file under the 400 LoC
 * convention. These functions mutate the passed-in state and socket refs
 * in place. This module owns the forfeit grace timer (`armForfeitTimer`
 * holds the `setTimeout`); `game-manager.ts` owns the timers map and the
 * end-game callback, so there is no circular dependency.
 *
 * Lifecycle:
 *   1. `handleDisconnect` — WS socket drops → freeze paddle.
 *   2. `handleReconnect`  — WS re-attach → thaw paddle.
 *
 * Grace period and forfeit timer arming: `game-manager.ts::armForfeitTimer`.
 */

import { GRACE_PERIOD_MS } from '@cryptoduels/shared/games/pong/constants';
import { logger } from '../../logger.js';
import type { PongEndReason, PongGame } from './types.js';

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

/**
 * Arm the forfeit grace timer for a disconnected player. When
 * `GRACE_PERIOD_MS` elapses without a reconnect, the disconnected slot
 * forfeits and the opponent wins.
 *
 * Moved here from `game-manager.ts` (enforced 400-line cap) — the manager owns
 * the timers map and passes it in, so ownership stays explicit and there is
 * no circular dependency.
 *
 * @param args.timers — the manager-owned forfeit timer map (mutated in place).
 * @param args.game — the active game whose player disconnected.
 * @param args.disconnectedSlot — slot that dropped (`1` | `2`).
 * @param args.endGame — manager end-game callback (fires the resolver path).
 */
export function armForfeitTimer(args: {
  timers: Map<bigint, ForfeitTimer>;
  game: PongGame;
  disconnectedSlot: 1 | 2;
  endGame: (game: PongGame, winner: 'p1' | 'p2', reason: PongEndReason) => void;
}): void {
  const { timers, game, disconnectedSlot, endGame } = args;
  const existing = timers.get(game.state.duelId);
  if (existing) clearTimeout(existing.handle);
  const handle = setTimeout(() => {
    timers.delete(game.state.duelId);
    if (game.state.status !== 'active') return; // Resolved before grace expired.
    const winner: 'p1' | 'p2' = disconnectedSlot === 1 ? 'p2' : 'p1';
    logger.info('pong:forfeit_triggered', {
      duelId: game.state.duelId,
      forfeitedSlot: disconnectedSlot,
      winner,
    });
    endGame(game, winner, 'forfeit');
  }, GRACE_PERIOD_MS);
  timers.set(game.state.duelId, {
    duelId: game.state.duelId,
    slot: disconnectedSlot,
    handle,
  });
}
