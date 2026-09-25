/**
 * Pong end-to-end integration test — manager + loop + resolver wired through
 * the real TypedEventBus and against a mocked DuelCreator.
 *
 * @security Verifies the full money-path pipeline survives a real game:
 *   - PongLoop ticks the manager at 60Hz (fake hrtime + fake timers)
 *   - manager.endGame fires the GameEndHandler that emits PongGameEnded
 *   - PongResolver consumes the event and calls resolveSkillDuel exactly once
 *     with the correct winnerIndex + 0x-prefixed replayHash
 *   - Forfeit grace path: disconnect → 5s timeout → resolveSkillDuel(opponent)
 *   - Loop drift over 60s simulated stays ≤ 100 ms (REQ-P1)
 *
 * The test stays focused on the wire-level contracts the resolver depends on;
 * the engine internals (physics, scoring, anti-cheat) are covered exhaustively
 * in game-manager.test.ts and physics.property.test.ts.
 */

import { FIXED_DT_NS, GRACE_PERIOD_MS } from '@cryptoduels/shared/src/games/pong/constants.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { DuelCreator } from '../../duels/creator.js';
import { DuelStateManager, WorkerDuelStatus } from '../../duels/state.js';
import { TypedEventBus } from '../../infra/event-bus.js';
import { PongGameManager } from './game-manager.js';
import { PongLoop } from './loop.js';
import { PongResolver } from './resolver.js';

const DUEL_ID = 1234n;
const SEED = 987_654_321;
const WAKE_MS = 8;

/**
 * Fake monotonic clock — paired with `vi.useFakeTimers()` so setInterval
 * callbacks fire on `vi.advanceTimersByTime(N)` and the loop's hrtime
 * accumulator sees the same elapsed time.
 */
function makeFakeClock(): { now: () => bigint; advanceMs: (ms: number) => void } {
  let nowNs = 0n;
  return {
    now: () => nowNs,
    advanceMs: (ms: number) => {
      nowNs += BigInt(ms) * 1_000_000n;
    },
  };
}

function makeDuelCreatorMock(): DuelCreator {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtx' as `0x${string}`),
  } as unknown as DuelCreator;
}

interface PongHarness {
  manager: PongGameManager;
  loop: PongLoop;
  resolver: PongResolver;
  duelCreator: DuelCreator;
  bus: TypedEventBus;
  duelState: DuelStateManager;
  drawSeedSvc: {
    requestDrawSeed: ReturnType<typeof vi.fn>;
    resolveDrawSeed: ReturnType<typeof vi.fn>;
    resumePendingDraw: ReturnType<typeof vi.fn>;
  };
  clock: { now: () => bigint; advanceMs: (ms: number) => void };
  advance(ms: number): void;
  startGame(): void;
}

/**
 * Wire the full PongGameManager + PongLoop + PongResolver chain against a
 * real TypedEventBus and a mocked DuelCreator. Mirrors the production
 * composition root in apps/worker/src/index.ts (minus the WS layer).
 */
function bootPongHarness(): PongHarness {
  const clock = makeFakeClock();
  const manager = new PongGameManager();
  const loop = new PongLoop(manager, clock.now);
  const bus = new TypedEventBus();
  const duelState = new DuelStateManager();
  const duelCreator = makeDuelCreatorMock();
  const drawSeedSvc = {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
  const resolver = new PongResolver(duelCreator, duelState, drawSeedSvc);

  manager.setGameEndHandler((ctx) => {
    bus.emit('PongGameEnded', {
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
  });

  resolver.start(bus);

  return {
    manager,
    loop,
    resolver,
    duelCreator,
    bus,
    duelState,
    drawSeedSvc,
    clock,
    advance(ms: number): void {
      clock.advanceMs(ms);
      vi.advanceTimersByTime(ms);
    },
    startGame(): void {
      duelState.addDuel({
        duelId: DUEL_ID,
        player1: PLAYER_A,
        player2: PLAYER_B,
        gameType: GameType.PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
      manager.createGame({
        duelId: DUEL_ID,
        seed: SEED,
        p1Address: PLAYER_A,
        p2Address: PLAYER_B,
        p1Ws: null,
        p2Ws: null,
        startedAtNs: clock.now(),
        isBot: false,
      });
    },
  };
}

describe('Pong integration — manager → loop → resolver → DuelCreator', () => {
  let h: PongHarness;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    h = bootPongHarness();
    // Loop is started per-test; settlement tests don't need a running tick
    // (manager.endGame is the only call site they exercise), so leaving the
    // loop off avoids `vi.runAllTimersAsync` hitting the recursive setInterval.
  });

  afterEach(async () => {
    h.resolver.stop();
    await h.resolver.drain(1_000);
    h.loop.stop();
    h.manager.shutdown();
    vi.useRealTimers();
  });

  /**
   * Drain the bus → resolver pipeline without running pending setInterval
   * timers (the loop's setInterval is recursive — `vi.runAllTimersAsync`
   * would hit the 10k-timer guard). Manager.endGame emits synchronously on
   * the bus; the resolver's listener returns a promise we await via drain.
   */
  async function flushResolver(): Promise<void> {
    // Yield to microtasks so the bus subscriber's `void this.resolve(payload)`
    // gets a chance to wire its inflight entry.
    await Promise.resolve();
    await Promise.resolve();
    await h.resolver.drain(1_000);
  }

  it('IT.1 — manager.endGame(p1, points) drives a single resolveSkillDuel(duelId, 1, hash)', async () => {
    h.startGame();
    const game = h.manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    h.manager.endGame(game, 'p1', 'points');
    await flushResolver();

    const resolveFn = vi.mocked(h.duelCreator.resolveSkillDuel);
    expect(resolveFn).toHaveBeenCalledTimes(1);
    const args = resolveFn.mock.calls[0];
    expect(args?.[0]).toBe(DUEL_ID);
    expect(args?.[1]).toBe(1); // winnerIndex 1 = p1
    expect(args?.[2]).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it('IT.2 — replayHash is a 0x-prefixed 32-byte hex (32 bytes = 64 hex chars)', async () => {
    h.startGame();
    const game = h.manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    h.manager.endGame(game, 'p2', 'points');
    await flushResolver();

    const replayHash = vi.mocked(h.duelCreator.resolveSkillDuel).mock.calls[0]?.[2];
    expect(replayHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it('IT.3 — disconnect → 5s grace timeout → resolveSkillDuel(opponent)', async () => {
    h.startGame();

    // p1 disconnects at t=10s — uses real setTimeout for the grace timer,
    // which fake timers honour without driving the loop's setInterval.
    h.clock.advanceMs(10_000);
    h.manager.handleDisconnect(PLAYER_A, h.clock.now());

    // Advance just past the grace period; the manager's grace setTimeout
    // fires inside this window.
    vi.advanceTimersByTime(GRACE_PERIOD_MS + 50);

    await flushResolver();

    const resolveFn = vi.mocked(h.duelCreator.resolveSkillDuel);
    expect(resolveFn).toHaveBeenCalledTimes(1);
    expect(resolveFn.mock.calls[0]?.[1]).toBe(2); // p2 wins the forfeit
  });

  it('IT.4 — 60s simulated drift: total physics steps ≈ 3600 (≤ 100ms drift)', () => {
    // Drive 60s of wakes. No game created — measures pure loop drift.
    h.loop.start();
    const totalWakes = (60 * 1000) / WAKE_MS;
    for (let i = 0; i < totalWakes; i++) {
      h.advance(WAKE_MS);
    }
    h.loop.stop();

    const expectedSteps = 60 * 60; // 3600 at 60 Hz
    const stepDelta = Math.abs(h.loop.totalSteps - expectedSteps);
    const driftMs = (stepDelta * Number(FIXED_DT_NS)) / 1_000_000;
    expect(h.loop.accumulatorResidueNs).toBeLessThan(FIXED_DT_NS);
    expect(driftMs).toBeLessThanOrEqual(100);
  });

  it('IT.5 — sudden_death tiebreak: resolver delegates to drawSeedService (no crypto.getRandomValues)', async () => {
    h.startGame();
    const game = h.manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    h.manager.endGame(game, null, 'sudden_death');
    await flushResolver();

    // The resolver delegates to drawSeedService.requestDrawSeed, NOT a local RNG.
    expect(h.drawSeedSvc.requestDrawSeed).toHaveBeenCalledTimes(1);
    expect(h.drawSeedSvc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(h.duelCreator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('IT.6 — reason=draw with winner=null routes to drawSeedService.requestDrawSeed', async () => {
    h.startGame();
    const game = h.manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    h.manager.endGame(game, null, 'draw');
    await flushResolver();

    // A plain 'draw' without winner also uses the draw-seed service (same path as sudden_death).
    expect(h.drawSeedSvc.requestDrawSeed).toHaveBeenCalledTimes(1);
    expect(h.duelCreator.resolveSkillDuel).not.toHaveBeenCalled();
  });
});
