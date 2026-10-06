/**
 * Skill game routing — dispatches game-specific start logic for chess and
 * pong duels.
 *
 * Kept separate from the command handlers so that skill game managers
 * (ChessGameManager, PongGameManager) can be optional dependencies — the
 * command layer (`handleDuelCreated`) has no concept of game managers,
 * so the processor wires them up here in the event flow.
 *
 * @security No fund movement — this code only initiates in-game state
 * so the client knows its color/side.  Funds are escrowed by the Vault
 * contract; the on-chain DuelCreated event is the source of truth.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { startChessDuel } from './chess-handlers.js';
import { startPongDuel } from './pong-handlers.js';
import type { DuelCreatedArgs } from './types.js';

/** Injected dependencies for routing. */
interface SkillGameDeps {
  readonly chessManager?: import('../chess/game-manager.js').ChessGameManager;
  readonly pongManager?: import('../games/pong/game-manager.js').PongGameManager;
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
}

/**
 * Route a DuelCreated event to the correct game-specific start handler.
 *
 * - CHESS → startChessDuel (warns if no chess manager)
 * - PONG  → startPongDuel  (warns if no pong manager)
 * - OTHER → notifyPlayers with duel:resolving so the client can poll.
 *
 * @param args       — The raw DuelCreated args (contains duelId, players, etc.)
 * @param player1    — Lowercased address of player 1
 * @param player2    — Lowercased address of player 2
 * @param gameType   — Normalised GameType value (already validated)
 * @param deps       — Optional chess/pong managers, sessions, delivery
 */
export function routeGameStart(
  args: DuelCreatedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  gameType: GameType,
  deps: SkillGameDeps,
): void {
  const duelId = args.duelId.toString();

  if (gameType === GameType.CHESS) {
    if (deps.chessManager) {
      startChessDuel(args, player1, player2, {
        chessManager: deps.chessManager,
        sessions: deps.sessions,
        deliveryManager: deps.deliveryManager,
      });
    } else {
      logger.warn('event:skill_game_no_manager', { duelId, gameType });
    }
  } else if (gameType === GameType.PONG) {
    if (deps.pongManager) {
      startPongDuel(args, player1, player2, {
        pongManager: deps.pongManager,
        sessions: deps.sessions,
        deliveryManager: deps.deliveryManager,
      });
    } else {
      logger.warn('event:pong_no_manager', { duelId, gameType });
    }
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'duel:resolving',
      payload: { duelId },
    });
  }
}
