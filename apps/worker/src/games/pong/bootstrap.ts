/**
 * Composition root for Pong infrastructure.
 *
 * @security Money path: bridges the PongGameManager onGameEnd callback to the
 * TypedEventBus (PongGameEnded), which PongResolver consumes for on-chain
 * settlement. The resolver follows the deferred-start pattern (see index.ts
 * step 6a') — start it AFTER the event listener completes its initial replay.
 */

import type { DrawSeedService } from '../../chess/resolver.js';
import type { DuelCreator } from '../../duels/creator.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import { logger } from '../../logger.js';
import { PongBot } from './bot.js';
import type { GameEndContext } from './game-manager.js';
import { PongGameManager } from './game-manager.js';
import { PongLoop } from './loop.js';
import { PongResolver } from './resolver.js';

/**
 * How long a finished game stays in the ended-games map.
 *
 * Bounds the map when `emitPongResolved` never fires (worker restart between
 * endGame and the SkillDuelResolved confirmation). Long enough that a late
 * confirmation still finds the entry, short enough to stay small.
 */
const ENDED_GAME_TTL_MS = 60_000;

export interface PongBootstrap {
  readonly manager: PongGameManager;
  readonly loop: PongLoop;
  readonly resolver: PongResolver;
  /** Short-lived cache bridging the endGame callback to emitPongResolved/emitPongDraw. */
  readonly endedGames: Map<bigint, { reason: GameEndContext['reason'] }>;
}

export interface PongBootstrapDeps {
  readonly bus: TypedEventBus;
  readonly duelCreator: DuelCreator;
  readonly duelState: DuelStateManager;
  readonly drawSeedService: DrawSeedService;
}

export function createPongBootstrap(deps: PongBootstrapDeps): PongBootstrap {
  const manager = new PongGameManager();
  const bot = PongBot.fromEnv(process.env);
  manager.setBot(bot);
  /** Bridges endGame reason to emitPongResolved/emitPongDraw on the wire path. */
  const endedGames = new Map<bigint, { reason: GameEndContext['reason'] }>();

  manager.setGameEndHandler((ctx) => {
    const duelId = ctx.game.state.duelId;
    endedGames.set(duelId, { reason: ctx.reason });
    // TTL cleanup: prevent unbounded growth if emitPongResolved never fires
    // (e.g. worker restart between endGame and SkillDuelResolved confirmation).
    setTimeout(() => endedGames.delete(duelId), ENDED_GAME_TTL_MS).unref();

    deps.bus.emit('PongGameEnded', {
      duelId,
      winner:
        ctx.winner === 'p1'
          ? ctx.game.state.p1Address
          : ctx.winner === 'p2'
            ? ctx.game.state.p2Address
            : null,
      reason: ctx.reason,
      replayLog: ctx.game.state.replayLog,
      seed: ctx.game.state.seed,
      timeRemainingMs: ctx.game.state.timeRemainingMs,
      p1Address: ctx.game.state.p1Address,
      p2Address: ctx.game.state.p2Address,
    });
    logger.info('pong:game_end_callback', {
      action: 'pong_game_end_callback',
      duelId: duelId.toString(),
      winner: ctx.winner,
      reason: ctx.reason,
    });
  });

  const loop = new PongLoop(manager);
  const resolver = new PongResolver(deps.duelCreator, deps.duelState, deps.drawSeedService);

  return { manager, loop, resolver, endedGames };
}

/**
 * Graceful shutdown for the pong infrastructure. Order matters on the money
 * path — produce-first-then-drain pattern:
 *
 *   1. `loop.stop()` — silence the producer. No more physics ticks → no more
 *      `endGame` triggered by score/time/sudden-death. Forfeit timers that
 *      were already armed (via `handleDisconnect`) remain pending and may
 *      still fire `endGame` during the drain window — that is intentional,
 *      because those represent real player disconnects that should settle.
 *   2. `await drain(...)` — let the resolver finish in-flight settlements
 *      AND any forfeit-driven `PongGameEnded` events that arrive during the
 *      drain window. The bus is still subscribed at this point, so events
 *      flowing through `endGame → onGameEnd → bus.emit` are captured.
 *   3. `resolver.stop()` — unsubscribe + abort retry loops. Anything still
 *      in-flight after the drain timeout is logged FATAL by the resolver;
 *      the on-chain duel stays ACTIVE and `DuelReaper` reclaims funds via
 *      `cancelDuel` after CANCEL_DELAY.
 *   4. `manager.shutdown()` — clear games + cancel pending forfeit timers.
 *      Active games dropped here are the worker's safety net for SIGTERM
 *      mid-game; DuelReaper handles their on-chain resolution.
 *
 * Reversing 1 ↔ 3 (stopping the resolver first) would cause score-driven
 * `endGame` events between unsubscribe and `loop.stop()` to silently lose
 * `resolveSkillDuel` settlements — fund-loss path.
 */
export async function shutdownPongBootstrap(
  pong: PongBootstrap,
  drainTimeoutMs = 5000,
): Promise<void> {
  pong.loop.stop();
  try {
    await pong.resolver.drain(drainTimeoutMs);
  } catch (err) {
    logger.warn('worker:pong_resolver_drain_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  pong.resolver.stop();
  pong.manager.shutdown();
}
