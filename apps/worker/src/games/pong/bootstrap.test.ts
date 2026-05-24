/**
 * Pong bootstrap tests — composition root + graceful shutdown ordering.
 *
 * @security Money path. The shutdown sequence must drain in-flight on-chain
 * settlements before unsubscribing the resolver. Reversing the order silently
 * loses `resolveSkillDuel` events emitted by the loop's score/time logic
 * between `resolver.stop()` and `loop.stop()`.
 *
 * BS.1: shutdown stops the loop BEFORE unsubscribing the resolver, so a
 *       score-driven `endGame` during the drain window still reaches the bus
 *       subscriber and triggers `resolveSkillDuel`.
 * BS.2: shutdown drains in-flight settlements before clearing the manager.
 *
 * T-M1 additions:
 *   PH.2 — setGameEndHandler callback populates endedGames with { reason }
 *   PH.6 — endedGames TTL cleanup: entry removed after 60 s (fake timers)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TypedEventBus } from '../../infra/event-bus.js';
import { DuelStateManager } from '../../duels/state.js';
import type { DuelCreator } from '../../duels/creator.js';
import { createPongBootstrap, shutdownPongBootstrap } from './bootstrap.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

function makeDuelCreator(): DuelCreator {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtx'),
    resolveSkillDuelDraw: vi.fn().mockResolvedValue('0xtx'),
  } as unknown as DuelCreator;
}

describe('Pong bootstrap — graceful shutdown ordering', () => {
  let bus: TypedEventBus;
  let duelCreator: DuelCreator;
  let duelState: DuelStateManager;

  beforeEach(() => {
    bus = new TypedEventBus();
    duelCreator = makeDuelCreator();
    duelState = new DuelStateManager();
  });

  it('BS.1 — shutdown stops the loop BEFORE unsubscribing the resolver', async () => {
    const pong = createPongBootstrap({ bus, duelCreator, duelState });
    pong.loop.start();
    pong.resolver.start(bus);

    // Record method-call order via spy timestamps.
    const order: string[] = [];
    const loopStopSpy = vi.spyOn(pong.loop, 'stop').mockImplementation(() => {
      order.push('loop.stop');
    });
    const resolverStopSpy = vi.spyOn(pong.resolver, 'stop').mockImplementation(() => {
      order.push('resolver.stop');
    });
    const resolverDrainSpy = vi
      .spyOn(pong.resolver, 'drain')
      .mockImplementation(async () => {
        order.push('resolver.drain');
      });
    const managerShutdownSpy = vi.spyOn(pong.manager, 'shutdown').mockImplementation(() => {
      order.push('manager.shutdown');
    });

    await shutdownPongBootstrap(pong, 100);

    // @security The order is the contract: stop producer, drain consumer,
    // unsubscribe consumer, clear state. Anything else risks silent loss of
    // resolveSkillDuel on score-driven endGame during shutdown.
    expect(order).toEqual([
      'loop.stop',
      'resolver.drain',
      'resolver.stop',
      'manager.shutdown',
    ]);

    loopStopSpy.mockRestore();
    resolverStopSpy.mockRestore();
    resolverDrainSpy.mockRestore();
    managerShutdownSpy.mockRestore();
  });

  it('BS.2 — drain failure does NOT skip resolver.stop or manager.shutdown', async () => {
    const pong = createPongBootstrap({ bus, duelCreator, duelState });
    pong.loop.start();
    pong.resolver.start(bus);

    const resolverStopSpy = vi.spyOn(pong.resolver, 'stop');
    const managerShutdownSpy = vi.spyOn(pong.manager, 'shutdown');
    vi.spyOn(pong.resolver, 'drain').mockRejectedValue(new Error('drain blew up'));

    await expect(shutdownPongBootstrap(pong, 10)).resolves.toBeUndefined();

    expect(resolverStopSpy).toHaveBeenCalledTimes(1);
    expect(managerShutdownSpy).toHaveBeenCalledTimes(1);
  });
});

// ── T-M1: endedGames cache wiring ────────────────────────────────────────────

const ADDR_P1 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const ADDR_P2 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

describe('PH.2 — setGameEndHandler callback populates endedGames cache', () => {
  let localBus: TypedEventBus;
  let localDuelCreator: DuelCreator;
  let localDuelState: DuelStateManager;

  beforeEach(() => {
    localBus = new TypedEventBus();
    localDuelCreator = makeDuelCreator();
    localDuelState = new DuelStateManager();
  });

  it('calling endGame fires the handler and stores { reason } in endedGames', () => {
    const pong = createPongBootstrap({ bus: localBus, duelCreator: localDuelCreator, duelState: localDuelState });

    // Create a game so endGame has a valid target.
    const game = pong.manager.createGame({
      duelId: 99n,
      seed: 0,
      p1Address: ADDR_P1,
      p2Address: ADDR_P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: true,
    });

    // endedGames is the exposed cache on the bootstrap return value.
    expect(pong.endedGames.has(99n)).toBe(false);

    pong.manager.endGame(game, 'p1', 'forfeit');

    expect(pong.endedGames.get(99n)).toEqual({ reason: 'forfeit' });
  });
});

describe('PH.6 — endedGames TTL cleanup after 60s', () => {
  let localBus: TypedEventBus;
  let localDuelCreator: DuelCreator;
  let localDuelState: DuelStateManager;

  beforeEach(() => {
    vi.useFakeTimers();
    localBus = new TypedEventBus();
    localDuelCreator = makeDuelCreator();
    localDuelState = new DuelStateManager();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cache entry is removed after 60 000 ms', () => {
    const pong = createPongBootstrap({ bus: localBus, duelCreator: localDuelCreator, duelState: localDuelState });

    const game = pong.manager.createGame({
      duelId: 77n,
      seed: 0,
      p1Address: ADDR_P1,
      p2Address: ADDR_P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: true,
    });

    pong.manager.endGame(game, null, 'draw');

    // Entry must exist immediately after endGame.
    expect(pong.endedGames.has(77n)).toBe(true);

    // Advance fake clock past the 60 s TTL.
    vi.advanceTimersByTime(60_000);

    // Entry must be gone after TTL fires.
    expect(pong.endedGames.has(77n)).toBe(false);
  });
});
