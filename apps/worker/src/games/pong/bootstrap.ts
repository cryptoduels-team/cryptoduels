/**
 * Composition root for Pong infrastructure.
 *
 * @security Money path: bridges the PongGameManager onGameEnd callback to the
 * TypedEventBus (PongGameEnded), which PongResolver consumes for on-chain
 * settlement. The resolver follows the deferred-start pattern (see index.ts
 * step 6a') — start it AFTER the event listener completes its initial replay.
 */

import type { DuelCreator } from '../../duels/creator.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import { logger } from '../../logger.js';
import { PongGameManager } from './game-manager.js';
import { PongLoop } from './loop.js';
import { PongResolver } from './resolver.js';

export interface PongBootstrap {
  readonly manager: PongGameManager;
  readonly loop: PongLoop;
  readonly resolver: PongResolver;
}

export interface PongBootstrapDeps {
  readonly bus: TypedEventBus;
  readonly duelCreator: DuelCreator;
  readonly duelState: DuelStateManager;
}

export function createPongBootstrap(deps: PongBootstrapDeps): PongBootstrap {
  const manager = new PongGameManager();
  manager.setGameEndHandler((ctx) => {
    deps.bus.emit('PongGameEnded', {
      duelId: ctx.game.state.duelId,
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
      duelId: ctx.game.state.duelId.toString(),
      winner: ctx.winner,
      reason: ctx.reason,
    });
  });

  const loop = new PongLoop(manager);
  const resolver = new PongResolver(deps.duelCreator, deps.duelState);

  return { manager, loop, resolver };
}

/**
 * Graceful shutdown for the pong infrastructure. Order matters on the money
 * path: stop the resolver subscription first (unsubscribe + abort signal),
 * drain in-flight on-chain retries, then kill the tick, then clear manager
 * state. Reversing risks losing in-flight `resolveSkillDuel` settlements.
 */
export async function shutdownPongBootstrap(
  pong: PongBootstrap,
  drainTimeoutMs = 5000,
): Promise<void> {
  pong.resolver.stop();
  try {
    await pong.resolver.drain(drainTimeoutMs);
  } catch (err) {
    logger.warn('worker:pong_resolver_drain_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  pong.loop.stop();
  pong.manager.shutdown();
}
