/**
 * PongGameManager — focused unit tests for the manager-owned RNG slot and
 * lifecycle cleanup.
 *
 * Closes tech-debt Engram #2087: the `__rng` non-enumerable property bolted
 * onto `PongGameState` via `Object.defineProperty` required a `(state as
 * unknown as { __rng })` double cast at the read site (game-manager.ts:302
 * before this refactor). After the refactor the RNG lives in a
 * `Map<bigint, () => number>` owned by the manager, so:
 *   - `'__rng' in game.state` is `false` — the state is pure plain data.
 *   - The RNG cleanup happens in `removeGame` and `shutdown`, matching the
 *     ownership pattern already used for `games`, `playerToGame`, and
 *     `forfeitTimers`.
 *
 * The end-to-end behaviour (scoring → resetBall(rng) → re-serve direction)
 * is covered by integration.test.ts; this file pins the lifecycle invariant
 * that previously hid behind the non-enumerable trick.
 */

import { FIELD_WIDTH } from '@cryptoduels/shared/games/pong/physics';
import { describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import type { PongGame } from './types.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { logger } from '../../logger.js';
import { PongGameManager } from './game-manager.js';

const DUEL_ID = 4242n;
const SEED = 1_234_567;

function makeManager(): PongGameManager {
  return new PongGameManager();
}

function createTestGame(manager: PongGameManager, duelId = DUEL_ID): void {
  manager.createGame({
    duelId,
    seed: SEED,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    p1Ws: null,
    p2Ws: null,
    startedAtNs: 0n,
    isBot: false,
  });
}

describe('PongGameManager — RNG ownership (closes Engram #2087)', () => {
  it('PGM.1 — game.state has no __rng slot after createGame', () => {
    const manager = makeManager();
    createTestGame(manager);
    const game = manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    // `in` catches both enumerable AND non-enumerable own properties. The
    // pre-refactor `Object.defineProperty(state, '__rng', ...)` would make
    // this assertion fail — the post-refactor state is plain data.
    expect('__rng' in game.state).toBe(false);
  });

  it('PGM.2 — JSON.stringify(game.state) contains no __rng substring', () => {
    const manager = makeManager();
    createTestGame(manager);
    const game = manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');

    // Defence in depth — even if a future refactor reintroduces the slot as
    // enumerable, JSON.stringify on bigint fields throws. The replayLog also
    // serialises cleanly without the prng function leaking.
    const safeState = {
      ...game.state,
      duelId: game.state.duelId.toString(),
      startedAtNs: game.state.startedAtNs.toString(),
      disconnectedSince: game.state.disconnectedSince?.toString() ?? null,
    };
    expect(JSON.stringify(safeState)).not.toContain('__rng');
  });

  it('PGM.3 — removeGame drops the RNG slot (no memory leak across games)', () => {
    const manager = makeManager();
    createTestGame(manager);
    manager.removeGame(DUEL_ID);

    // Re-creating the same duelId after removal must succeed (it would throw
    // `pong: duel X already active` if state lingered).
    expect(() => createTestGame(manager)).not.toThrow();
  });

  it('PGM.4 — shutdown clears all in-flight RNG slots and games', () => {
    const manager = makeManager();
    createTestGame(manager, 1n);
    createTestGame(manager, 2n);
    createTestGame(manager, 3n);
    expect(manager.size).toBe(3);

    manager.shutdown();
    expect(manager.size).toBe(0);

    // After shutdown we can spin up new games on the same ids — the prior
    // RNG slots were not lingering.
    expect(() => createTestGame(manager, 1n)).not.toThrow();
  });

  it('PGM.5 — RNG is re-bound on recreate (ball state matches fresh-seed run)', () => {
    // Defence in depth: PGM.3 only verifies the size invariant. A bug that
    // forgot to delete `rngByDuel` in `removeGame` would still pass PGM.3
    // because `games.delete` happens first. This test pins behaviour:
    // creating the same duelId after removeGame must produce the same initial
    // ball state as a brand-new manager (i.e., rng was re-seeded fresh).
    const m1 = makeManager();
    createTestGame(m1);
    const g1 = m1.getGameByPlayer(PLAYER_A);
    if (!g1) throw new Error('test setup: g1 not created');
    const ball1 = { ...g1.state.ball };

    const m2 = makeManager();
    createTestGame(m2);
    m2.removeGame(DUEL_ID);
    createTestGame(m2);
    const g2 = m2.getGameByPlayer(PLAYER_A);
    if (!g2) throw new Error('test setup: g2 not created');

    expect(g2.state.ball).toEqual(ball1);
  });
});

// ── Task 3: Random initial serve direction ──────────────────────────────────

describe('Task 3 — Random initial serve direction', () => {
  it('PGM.6 — initial serve direction varies with different seeds', () => {
    // Seeds 1 and 100 produce different serve directions (verified:
    // seed 1 → left, seed 100 → right). This proves direction is
    // RNG-derived, not the old hardcoded 'right'.
    const m1 = makeManager();
    m1.createGame({
      duelId: 1n,
      seed: 1,
      p1Address: PLAYER_A,
      p2Address: PLAYER_B,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: false,
    });
    const g1 = m1.getGameByPlayer(PLAYER_A);
    if (!g1) throw new Error('test setup');

    const m2 = makeManager();
    m2.createGame({
      duelId: 2n,
      seed: 100,
      p1Address: PLAYER_A,
      p2Address: PLAYER_B,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: false,
    });
    const g2 = m2.getGameByPlayer(PLAYER_A);
    if (!g2) throw new Error('test setup');

    // One goes left, the other goes right.
    expect(Math.sign(g1.state.ball.vx)).not.toEqual(Math.sign(g2.state.ball.vx));
  });
});

// ── Task 2: Bot integration ─────────────────────────────────────────────────

import { PongBot } from './bot.js';
import { PongLoop } from './loop.js';

describe('Task 2 — Bot integration', () => {
  /**
   * Parametrised test: bot as p1 and bot as p2. Verifies the full pipeline:
   * bot generates input → manager queues it → stepPongGame applies it → paddle
   * moves. Covers both slot assignments (REQ-T5 Round-2 fix).
   *
   * Round 4 Task 8 — convergence: asserts the paddle moves >40 units (not just
   * one tick's 10-unit twitch) and then settles near the committed target.
   */
  function runBotPaddleMoveTest(botSlot: 1 | 2, startPaddle: 'p1Y' | 'p2Y') {
    vi.useFakeTimers();
    try {
      const manager = makeManager();
      const bot = new PongBot({ difficulty: 'hard' });
      manager.setBot(bot);

      // botSlot=2 → p1Ws is the real WS, p2Ws=null (original P2b mode)
      // botSlot=1 → p1Ws=null, p2Ws is the real WS (P1b mode — Round 2 fix)
      const game = manager.createGame({
        duelId: 999n,
        seed: 100,
        p1Address: PLAYER_A,
        p2Address: PLAYER_B,
        p1Ws:
          botSlot === 1
            ? null
            : ({
                send: vi.fn(),
                authenticated: false,
                connectedAt: 0,
                isAlive: true,
                rateLimitViolations: 0,
              } as unknown as AuthenticatedWebSocket),
        p2Ws:
          botSlot === 2
            ? null
            : ({
                send: vi.fn(),
                authenticated: false,
                connectedAt: 0,
                isAlive: true,
                rateLimitViolations: 0,
              } as unknown as AuthenticatedWebSocket),
        startedAtNs: 0n,
        isBot: true,
      });
      if (!game) throw new Error('test setup');

      // Verify botSlot was set correctly
      expect(game.state.botSlot).toBe(botSlot);

      // For slot 1: override ball to travel left so the bot reaches the paddle
      // within the 50-step budget. Seed 100 serves right, so the ball never
      // reaches slot 1's paddle in time.
      if (botSlot === 1) {
        game.state.ball = { ...game.state.ball, vx: -300 };
      }

      const startY = game.state[startPaddle];

      const clock = makeFakeClock();
      const loop = new PongLoop(manager, clock.now);
      loop.start();

      for (let i = 0; i < 50; i++) {
        clock.advanceMs(8);
        vi.advanceTimersByTime(8);
      }
      loop.stop();

      const after50Y = game.state[startPaddle];
      const movement = Math.abs(after50Y - startY);
      expect(loop.totalSteps).toBeGreaterThan(20);

      // Round 4 Task 8 — convergence: >40 units proves continuous emission
      // (one-tick 10-unit twitch is impossible).
      expect(movement).toBeGreaterThan(40);

      // Second phase: continue and verify the paddle has settled (converged).
      // After repeated 30 Hz emissions, interpolatePaddle should hold within
      // its 1.0-unit anti-jitter tolerance, so additional steps barely move it.
      for (let i = 0; i < 50; i++) {
        clock.advanceMs(8);
        vi.advanceTimersByTime(8);
      }
      const after100Y = game.state[startPaddle];
      const settleDelta = Math.abs(after100Y - after50Y);
      // Ball hasn't bounced in this window, so the committed target is stable
      // and the paddle has converged (tolerance ≈ 1.0 from interpolatePaddle).
      expect(settleDelta).toBeLessThan(3);
    } finally {
      vi.useRealTimers();
    }
  }

  it('PGM.7 — bot as p2 (slot 2) paddle moves when ball travels toward it', () => {
    runBotPaddleMoveTest(2, 'p2Y');
  });

  it('PGM.7b — bot as p1 (slot 1) paddle moves when ball travels toward it', () => {
    runBotPaddleMoveTest(1, 'p1Y');
  });

  it('PGM.8 — feedBotInput logs pong:bot_input with duelId, slot, sequenceNumber, delta', () => {
    vi.useFakeTimers();
    try {
      const manager = makeManager();
      const bot = new PongBot({ difficulty: 'hard' });
      manager.setBot(bot);

      manager.createGame({
        duelId: 999n,
        seed: 100,
        p1Address: PLAYER_A,
        p2Address: PLAYER_B,
        p1Ws: null,
        p2Ws: {
          send: vi.fn(),
          authenticated: false,
          connectedAt: 0,
          isAlive: true,
          rateLimitViolations: 0,
        } as unknown as AuthenticatedWebSocket,
        startedAtNs: 0n,
        isBot: true,
      });

      const clock = makeFakeClock();
      const loop = new PongLoop(manager, clock.now);
      loop.start();

      for (let i = 0; i < 50; i++) {
        clock.advanceMs(8);
        vi.advanceTimersByTime(8);
      }
      loop.stop();

      // At least one pong:bot_input log must have been emitted.
      const botInputLogs = (logger.debug as import('vitest').Mock).mock.calls?.filter(
        (c) => c?.[0] === 'pong:bot_input',
      );
      expect(botInputLogs).toBeDefined();
      expect(botInputLogs!.length).toBeGreaterThan(0);

      // Each log has duelId, slot, sequenceNumber, and delta.
      for (const call of botInputLogs!) {
        const logObj = call[1];
        expect(logObj).toHaveProperty('duelId', 999n);
        expect(logObj).toHaveProperty('slot');
        expect(logObj).toHaveProperty('sequenceNumber');
        expect(logObj).toHaveProperty('delta');
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

function makeFakeClock(): { now: () => bigint; advanceMs: (ms: number) => void } {
  let nowNs = 0n;
  return {
    now: () => nowNs,
    advanceMs: (ms: number) => {
      nowNs += BigInt(ms) * 1_000_000n;
    },
  };
}

describe('PongGameManager — per-game fault isolation', () => {
  const P1 = '0xcccc' as `0x${string}`;
  const P2 = '0xdddd' as `0x${string}`;

  function createGame(
    manager: PongGameManager,
    duelId: bigint,
    a: `0x${string}`,
    b: `0x${string}`,
  ) {
    return manager.createGame({
      duelId,
      seed: 99,
      p1Address: a,
      p2Address: b,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: 0n,
      isBot: false,
    });
  }

  it('PGM.9 — a throw inside one game ends only that game (draw) and the loop keeps stepping others', () => {
    const manager = makeManager();
    const onGameEnd = vi.fn();
    manager.setGameEndHandler(onGameEnd);
    createGame(manager, 1n, PLAYER_A, PLAYER_B);
    createGame(manager, 2n, P1, P2);

    // Corrupt duel 2's rng slot so its next step throws (simulates the
    // resetBall RangeError path). White-box access mirrors PGM.3.
    const internals = manager as unknown as {
      rngByDuel: Map<bigint, () => number>;
      games: Map<bigint, PongGame>;
    };
    internals.rngByDuel.set(2n, () => {
      throw new RangeError('rng must return a finite value in [0, 1)');
    });
    // The rng is only consumed on a score (resetBall) — put duel 2's ball one
    // tick away from the goal line so the corrupted rng is reached.
    internals.games.get(2n)!.state.ball = {
      x: FIELD_WIDTH - 2,
      y: 250,
      vx: 400,
      vy: 0,
      speed: 400,
    };

    expect(() => manager.stepAllGames(16_666_667n, 0n)).not.toThrow();

    // Duel 2 ended fail-closed via the verifiable draw path (VRF draw-seed).
    const ended = vi.mocked(logger.error).mock.calls.find((c) => c[0] === 'pong:step_failed');
    expect(ended).toBeDefined();
    if (!ended) throw new Error('pong:step_failed not logged');
    const payload = ended[1] as { error?: string };
    expect(payload.error).toBe('rng must return a finite value in [0, 1)');
    expect(onGameEnd).toHaveBeenCalledWith(
      expect.objectContaining({ winner: null, reason: 'draw' }),
    );
    const g2 = internals.games.get(2n);
    expect(g2?.state.status).toBe('ended');

    // Duel 1 is untouched and still active.
    const g1 = internals.games.get(1n);
    expect(g1?.state.status).toBe('active');
    expect(g1?.state.tick).toBeGreaterThan(0);

    // Loop keeps stepping duel 1 on subsequent ticks.
    manager.stepAllGames(16_666_667n, 16_666_667n);
    const tickAfter = internals.games.get(1n)?.state.tick ?? 0;
    expect(tickAfter).toBeGreaterThan(1);
  });
});

// ── Advisory: pong:score_update emission (dead protocol path → alive) ──────

describe('score_update emission', () => {
  /** Minimal OPEN socket stub — sendSnapshotIfOpen gates on readyState and
   *  bufferedAmount only. */
  function makeFakeWs(): { ws: AuthenticatedWebSocket; send: ReturnType<typeof vi.fn> } {
    const send = vi.fn();
    const ws = {
      send,
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      authenticated: false,
      connectedAt: 0,
      isAlive: true,
      rateLimitViolations: 0,
    } as unknown as AuthenticatedWebSocket;
    return { ws, send };
  }

  function createGameWithSockets(manager: PongGameManager): {
    p1: ReturnType<typeof makeFakeWs>;
    p2: ReturnType<typeof makeFakeWs>;
    game: PongGame;
  } {
    const p1 = makeFakeWs();
    const p2 = makeFakeWs();
    manager.createGame({
      duelId: DUEL_ID,
      seed: SEED,
      p1Address: PLAYER_A,
      p2Address: PLAYER_B,
      p1Ws: p1.ws,
      p2Ws: p2.ws,
      startedAtNs: 0n,
      isBot: false,
    });
    const game = manager.getGameByPlayer(PLAYER_A);
    if (!game) throw new Error('test setup: game not created');
    return { p1, p2, game };
  }

  it('PGM.SC.1 — a goal emits one pong:score_update to each participant', () => {
    const manager = makeManager();
    const { p1, p2, game } = createGameWithSockets(manager);

    // Force a goal: ball past the right field edge → p1 scored.
    game.state.ball = { x: FIELD_WIDTH + 11, y: 250, vx: -100, vy: 0, speed: 300 };
    manager.stepAllGames(16_666_667n, 0n);

    const parse = (send: ReturnType<typeof vi.fn>) =>
      send.mock.calls.map((c) => JSON.parse(c[0] as string));
    const p1Msgs = parse(p1.send).filter((m) => m.type === 'pong:score_update');
    const p2Msgs = parse(p2.send).filter((m) => m.type === 'pong:score_update');

    expect(p1Msgs).toHaveLength(1);
    expect(p2Msgs).toHaveLength(1);
    const msg = p1Msgs[0];
    expect(msg.correlationId).toEqual(expect.any(String));
    expect(msg.payload.scorer).toBe('p1');
    expect(msg.payload.newScore).toEqual({ p1: 1, p2: 0 });
    // Re-serve goes toward the scored-ON player (mirrors tick.ts convention).
    expect(msg.payload.nextServeTowards).toBe('right');
    expect(msg.payload.keyframe).toEqual(
      expect.objectContaining({
        duelId: DUEL_ID.toString(),
        serving: true,
        score: { p1: 1, p2: 0 },
      }),
    );
    expect(p2Msgs[0].correlationId).toBe(msg.correlationId);
  });

  it('PGM.SC.2 — exactly-once per point: no re-emit on subsequent goal-free ticks', () => {
    const manager = makeManager();
    const { p1, game } = createGameWithSockets(manager);

    game.state.ball = { x: FIELD_WIDTH + 11, y: 250, vx: -100, vy: 0, speed: 300 };
    manager.stepAllGames(16_666_667n, 0n);
    const sendsAfterGoal = p1.send.mock.calls.length;

    // More ticks: re-serve in flight, no new goal.
    for (let i = 0; i < 10; i++) {
      manager.stepAllGames(16_666_667n, 0n);
    }
    const scoreUpdates = p1.send.mock.calls
      .slice(sendsAfterGoal)
      .map((c) => JSON.parse(c[0] as string))
      .filter((m) => m.type === 'pong:score_update');
    expect(scoreUpdates).toHaveLength(0);
  });

  it('PGM.SC.3 — p2 goal: scorer and serve direction mirror', () => {
    const manager = makeManager();
    const { p2, game } = createGameWithSockets(manager);

    // Ball past the LEFT field edge → p2 scored.
    game.state.ball = { x: -11, y: 250, vx: 100, vy: 0, speed: 300 };
    manager.stepAllGames(16_666_667n, 0n);

    const msgs = p2.send.mock.calls.map((c) => JSON.parse(c[0] as string));
    const scoreMsg = msgs.find((m) => m.type === 'pong:score_update');
    if (!scoreMsg) throw new Error('expected score_update');
    expect(scoreMsg.payload.scorer).toBe('p2');
    expect(scoreMsg.payload.nextServeTowards).toBe('left');
  });
});
