/**
 * PongBot unit tests — server-side AI with difficulty levels (T16 / REQ-W8, REQ-T5).
 *
 * Tests cover: reaction delay per difficulty, accuracy distribution per difficulty,
 * anticheat pass-through, determinism (same seed → same noise sequence),
 * env var parsing, and defensive null-state guard.
 *
 * Bot state is per-duelId. PRNG is mulberry32(seed + slot * 0x9E3779B1) —
 * separate from the physics PRNG that PongGameManager owns in `rngByDuel`.
 */

import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
} from '@cryptoduels/shared/games/pong/physics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PongGameState } from './types.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { mulberry32 } from '@cryptoduels/shared/games/pong/rng';
import { logger } from '../../logger.js';
import { gaussianNoise, PongBot } from './bot.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const SEED = 12345;
const DUEL_ID = 99n;
const P1 = '0xaaaa' as `0x${string}`;
const P2 = '0xbbbb' as `0x${string}`;

/** Build a minimal PongGameState — ball moving toward p2 paddle. */
function makeGame(opts?: Partial<PongGameState>): PongGameState {
  return {
    duelId: DUEL_ID,
    seed: SEED,
    p1Address: P1,
    p2Address: P2,
    startedAtNs: 0n,
    isBot: true,
    status: 'active',
    botSlot: 2,
    ball: {
      // Ball heading right toward p2 (positive vx)
      x: 400,
      y: FIELD_HEIGHT / 2,
      vx: 300,
      vy: 0,
      speed: 300,
    },
    p1Y: FIELD_HEIGHT / 2,
    p2Y: FIELD_HEIGHT / 2,
    p1TargetY: FIELD_HEIGHT / 2,
    p2TargetY: FIELD_HEIGHT / 2,
    score: { p1: 0, p2: 0 },
    serving: false,
    timeRemainingMs: 60_000,
    inputQueues: { p1: [], p2: [] },
    lastProcessedSeq: { p1: 0, p2: 0 },
    replayLog: [],
    tick: 1,
    disconnectedSince: null,
    disconnectedSlot: null,
    lastEndReason: null,
    suddenDeathMs: 0,
    ...opts,
  };
}

// ── Delay tests ──────────────────────────────────────────────────────────────

describe('PongBot — reaction delay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('easy bot delay ≈ 280ms ± 50ms', () => {
    const bot = new PongBot({ difficulty: 'easy' });
    const game = makeGame();
    // Step 1: enqueue reaction at t=0 (no output yet)
    const inputImmediate = bot.computeInput(game, 0n);
    expect(inputImmediate).toBeNull();

    // Step 2: at 330ms (280+50 upper bound), reaction must be ready
    const t330 = BigInt(330 * 1_000_000);
    const inputAt330 = bot.computeInput(game, t330);
    expect(inputAt330).not.toBeNull();

    // Verify NOT ready before lower bound (230ms)
    const bot2 = new PongBot({ difficulty: 'easy' });
    const game2 = makeGame();
    bot2.computeInput(game2, 0n); // enqueue
    const t229 = BigInt(229 * 1_000_000);
    expect(bot2.computeInput(game2, t229)).toBeNull();
  });

  it('normal bot delay ≈ 140ms ± 30ms', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();
    expect(bot.computeInput(game, 0n)).toBeNull(); // enqueue + no output

    const t170 = BigInt(170 * 1_000_000);
    expect(bot.computeInput(game, t170)).not.toBeNull();
  });

  it('hard bot delay ≈ 60ms ± 15ms', () => {
    const bot = new PongBot({ difficulty: 'hard' });
    const game = makeGame();
    expect(bot.computeInput(game, 0n)).toBeNull(); // enqueue + no output

    const t75 = BigInt(75 * 1_000_000);
    expect(bot.computeInput(game, t75)).not.toBeNull();
  });
});

// ── Accuracy tests ────────────────────────────────────────────────────────────

describe('PongBot — accuracy distribution', () => {
  /**
   * Run N bot computeInput cycles on a deterministic game state and measure
   * how often the returned paddleY lands within PADDLE_HEIGHT/2 of the
   * true ball-Y-at-paddle-X (a "hit").
   *
   * Two-step: first call at t=0 triggers the reaction queue; second call
   * at t=delay+1ms emits the result.
   */
  function measureAccuracy(difficulty: 'easy' | 'normal' | 'hard', iterations = 1000): number {
    // Ball at paddle X position already (no travel time to predict)
    const paddleX = FIELD_WIDTH - PADDLE_MARGIN - 6; // p2 paddle X center
    // Choose a delay larger than any difficulty's max delay
    const emitAtNs = BigInt(1_000 * 1_000_000); // 1000ms in nanoseconds
    let hits = 0;
    for (let i = 0; i < iterations; i++) {
      const seed = SEED + i; // Different seed per iteration for independent draws
      const bot = new PongBot({ difficulty });
      const game = makeGame({
        seed,
        duelId: BigInt(i),
        ball: { x: paddleX - 1, y: FIELD_HEIGHT / 2, vx: 300, vy: 0, speed: 300 },
      });
      // Step 1: enqueue reaction at t=0
      bot.computeInput(game, 0n);
      // Step 2: emit when delay has elapsed
      const input = bot.computeInput(game, emitAtNs);
      if (input !== null) {
        const trueY = FIELD_HEIGHT / 2;
        if (Math.abs(input.paddleY - trueY) <= PADDLE_HEIGHT / 2) {
          hits++;
        }
      }
    }
    return hits / iterations;
  }

  it('easy bot accuracy ≈ 0.71 ± 0.04 (1000 seeds)', () => {
    const accuracy = measureAccuracy('easy', 1000);
    expect(accuracy).toBeGreaterThanOrEqual(0.67);
    expect(accuracy).toBeLessThanOrEqual(0.75);
  });

  it('normal bot accuracy ≈ 0.90 ± 0.03 (1000 seeds)', () => {
    const accuracy = measureAccuracy('normal', 1000);
    expect(accuracy).toBeGreaterThanOrEqual(0.87);
    expect(accuracy).toBeLessThanOrEqual(0.93);
  });

  it('hard bot accuracy ≈ 0.99 ± 0.01 (1000 seeds)', () => {
    const accuracy = measureAccuracy('hard', 1000);
    expect(accuracy).toBeGreaterThanOrEqual(0.98);
    expect(accuracy).toBeLessThanOrEqual(1.0);
  });
});

// ── Anticheat integration ─────────────────────────────────────────────────────

describe('PongBot — anticheat pass-through', () => {
  it('bot input passes anticheat.validateInput as accept (no speed_clamp, no duplicate, no large_gap)', async () => {
    const { createAntiCheat } = await import('./anticheat.js');
    const ac = createAntiCheat();
    const bot = new PongBot({ difficulty: 'hard' });
    const game = makeGame();

    // Step 1: enqueue reaction at t=0 (ball vx>0 triggers prediction)
    bot.computeInput(game, 0n);
    // Step 2: emit after hard delay (60ms + margin = 200ms)
    const tReady = BigInt(200 * 1_000_000);
    const input = bot.computeInput(game, tReady);
    expect(input).not.toBeNull();

    const result = ac.validateInput(game, input!);
    expect(result.kind).toBe('accept');
  });
});

// ── Defensive null guard ──────────────────────────────────────────────────────

describe('PongBot — defensive guards', () => {
  it('computeInput returns null when game state has status ended', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame({ status: 'ended' });
    const result = bot.computeInput(game, BigInt(5_000 * 1_000_000));
    expect(result).toBeNull();
  });

  it('computeInput returns null when ball moving away from bot (vx negative for p2 slot)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    // Ball moving left (toward p1), bot is p2 — no prediction needed yet
    const game = makeGame({
      ball: { x: 400, y: FIELD_HEIGHT / 2, vx: -300, vy: 0, speed: 300 },
    });
    // At t=0, no pending reaction queued yet for a ball moving away
    const result = bot.computeInput(game, 0n);
    expect(result).toBeNull();
  });

  it('computeInput returns null when game has no botSlot (human-vs-human)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame({ isBot: false, botSlot: null });
    const result = bot.computeInput(game, BigInt(5_000 * 1_000_000));
    // Falls back to slot 2 — existing behavior for non-bot games
    expect(result).toBeNull();
  });
});

// ── Slot 1 prediction (Round 2 fix) ──────────────────────────────────────────

describe('PongBot — slot 1 prediction', () => {
  function makeGameForSlot1(opts?: Partial<PongGameState>): PongGameState {
    return makeGame({ botSlot: 1, ...opts });
  }

  it('predicts ball Y when ball travels left toward slot 1 (vx < 0)', () => {
    const tEmit = BigInt(100 * 1_000_000); // 100ms > hard delay
    const bot = new PongBot({ difficulty: 'hard' });
    const game = makeGameForSlot1({
      ball: { x: 400, y: FIELD_HEIGHT / 2, vx: -300, vy: 0, speed: 300 },
    });
    // Step 1: enqueue reaction at t=0 (vx<0 triggers prediction for slot 1)
    bot.computeInput(game, 0n);
    // Step 2: emit after delay
    const input = bot.computeInput(game, tEmit);
    expect(input).not.toBeNull();
    expect(input!.playerSlot).toBe(1);
    expect(input!.paddleY).toBeGreaterThanOrEqual(PADDLE_HEIGHT / 2);
    expect(input!.paddleY).toBeLessThanOrEqual(FIELD_HEIGHT - PADDLE_HEIGHT / 2);
  });

  it('returns null when ball moves away from slot 1 (vx >= 0)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGameForSlot1({
      ball: { x: 400, y: FIELD_HEIGHT / 2, vx: 300, vy: 0, speed: 300 },
    });
    // Ball moving right (away from slot 1) — no prediction for slot 1
    const result = bot.computeInput(game, 0n);
    expect(result).toBeNull();
  });

  it('botSlot=2 still predicts for slot 2 (backwards compatibility)', () => {
    const tEmit = BigInt(100 * 1_000_000);
    // Separate bot instances to avoid shared PRNG state
    const bot1 = new PongBot({ difficulty: 'hard' });
    const bot2 = new PongBot({ difficulty: 'hard' });
    const game1 = makeGameForSlot1({ botSlot: 2 });
    const game2 = makeGameForSlot1({ botSlot: 2 });

    bot1.computeInput(game1, 0n);
    bot2.computeInput(game2, 0n);

    const input1 = bot1.computeInput(game1, tEmit);
    const input2 = bot2.computeInput(game2, tEmit);
    expect(input1).not.toBeNull();
    expect(input2).not.toBeNull();
    expect(input1!.playerSlot).toBe(2);
    expect(input2!.playerSlot).toBe(2);
  });
});

// ── Round 4 Task 7: Continuous target emission ──────────────────────────────

describe('PongBot — continuous target emission (Round 4, Task 7)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(logger.info).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits at ~30 Hz after delay: same target, incrementing sequence', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();

    // t=0 — sign change (0→1), creates pending, no emission (before delay)
    bot.computeInput(game, 0n);

    // t=200ms (>140 ms normal delay) — first emission
    const r1 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r1).not.toBeNull();
    const targetY = r1!.paddleY;

    // t=240ms (~40 ms later, >33.33 ms throttle) — second emission, same target
    const r2 = bot.computeInput(game, BigInt(240 * 1_000_000));
    expect(r2).not.toBeNull();
    expect(r2!.paddleY).toBe(targetY);
    expect(r2!.sequenceNumber).toBe(r1!.sequenceNumber + 1);

    // t=280ms — third emission
    const r3 = bot.computeInput(game, BigInt(280 * 1_000_000));
    expect(r3).not.toBeNull();
    expect(r3!.paddleY).toBe(targetY);
    expect(r3!.sequenceNumber).toBe(r2!.sequenceNumber + 1);

    // Between emits (220 ms < 200+33.33) — null (throttle active)
    const rBetween = bot.computeInput(game, BigInt(220 * 1_000_000));
    expect(rBetween).toBeNull();
  });

  it('stops emitting when ball direction flips (toward → away)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();

    bot.computeInput(game, 0n); // enqueue

    const r1 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r1).not.toBeNull();

    // Flip direction: ball now moves left (away from p2 slot)
    game.ball.vx = -300;

    // Should clear pending via sign-change branch, return null
    const r2 = bot.computeInput(game, BigInt(250 * 1_000_000));
    expect(r2).toBeNull();
  });

  it('logs INFO pong:bot_approach on first emission of each approach', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();

    bot.computeInput(game, 0n);

    // First approach — should log
    bot.computeInput(game, BigInt(200 * 1_000_000));

    let calls = vi.mocked(logger.info).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('pong:bot_approach');
    const args1 = calls[0][1] as Record<string, unknown>;
    expect(args1.duelId).toBe(DUEL_ID);
    expect(args1.slot).toBe(2);
    expect(args1).toHaveProperty('targetY');
    expect(args1).toHaveProperty('currentY');
    expect(args1).toHaveProperty('delta');

    // Second approach (same bot, different duelId)
    const bot2 = new PongBot({ difficulty: 'normal' });
    const game2 = makeGame({ duelId: 9999n, seed: SEED + 1 });
    bot2.computeInput(game2, 0n);
    bot2.computeInput(game2, BigInt(200 * 1_000_000));

    calls = vi.mocked(logger.info).mock.calls;
    expect(calls).toHaveLength(2); // one per approach
    expect(calls[1][0]).toBe('pong:bot_approach');
  });

  it('continues incrementing sequence across approaches', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();

    // First approach: emit
    bot.computeInput(game, 0n);
    const r1 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r1).not.toBeNull();
    const seq1 = r1!.sequenceNumber;

    // Flip direction away → clears pending
    game.ball.vx = -300;
    bot.computeInput(game, BigInt(250 * 1_000_000));

    // Flip direction back toward bot → new approach
    game.ball.vx = 300;
    bot.computeInput(game, 0n); // re-queue with new sequenceNumber
    const r2 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r2).not.toBeNull();
    expect(r2!.sequenceNumber).toBe(seq1 + 1);
  });
});

// ── gaussianNoise golden test (Cat-C.1) ───────────────────────────────────────

describe('gaussianNoise — golden value (Node 22 LTS regression guard)', () => {
  it('mulberry32(1337) → gaussianNoise(prng, 1.0) = exact float pinned to Node 22 LTS', () => {
    // Pin the exact value observed on Node 22 LTS. If this test fails after a Node
    // upgrade, it means Math.log/sqrt/cos precision changed — update Dockerfile/railway.toml
    // to pin the new Node version AND update this golden value accordingly.
    const prng = mulberry32(1337);
    const sample = gaussianNoise(prng, 1.0);
    expect(sample).toBeCloseTo(0.6770211046367646, 10);
  });

  it('sigma=0: consumes 2 prng draws then returns 0 (PRNG stream alignment preserved)', () => {
    // With H2 fix: both sigma=0 and sigma>0 consume exactly 2 draws.
    // Verify by checking the PRNG state advances identically for sigma=0.
    const prng1 = mulberry32(42);
    gaussianNoise(prng1, 0); // sigma=0 — must consume 2 draws
    const afterSigma0 = prng1(); // 3rd draw

    const prng2 = mulberry32(42);
    gaussianNoise(prng2, 1.0); // sigma=1.0 — consumes 2 draws
    const afterSigma1 = prng2(); // 3rd draw

    expect(afterSigma0).toBe(afterSigma1); // Same PRNG state after both paths
  });
});

// ── Determinism ───────────────────────────────────────────────────────────────

describe('PongBot — determinism', () => {
  it('same seed → same noise sequence across two bot instances', () => {
    // Two-step: enqueue at t=0, emit at t=500ms
    const tEmit = BigInt(500 * 1_000_000);

    // Run bot A and bot B with same seed/duelId — must produce identical paddleY
    const results: Array<number | null> = [];
    for (let run = 0; run < 2; run++) {
      const bot = new PongBot({ difficulty: 'easy' });
      const game = makeGame({ seed: SEED, duelId: DUEL_ID });
      bot.computeInput(game, 0n); // enqueue
      const input = bot.computeInput(game, tEmit); // emit
      results.push(input?.paddleY ?? null);
    }

    expect(results[0]).not.toBeNull();
    expect(results[0]).toBe(results[1]);
  });

  it('different seed → different noise (probabilistic)', () => {
    const tEmit = BigInt(500 * 1_000_000);
    const paddleYs = new Set<number>();

    for (let seed = 0; seed < 20; seed++) {
      const bot = new PongBot({ difficulty: 'easy' });
      const game = makeGame({ seed, duelId: BigInt(seed) });
      bot.computeInput(game, 0n); // enqueue
      const input = bot.computeInput(game, tEmit); // emit
      if (input !== null) paddleYs.add(input.paddleY);
    }
    // With 20 different seeds, we expect > 5 distinct paddleY values (not all same)
    expect(paddleYs.size).toBeGreaterThan(5);
  });
});

// ── fromEnv ───────────────────────────────────────────────────────────────────

describe('PongBot.fromEnv', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
    vi.mocked(logger.info).mockClear();
  });

  it('missing PONG_BOT_DIFFICULTY → defaults to normal, no warn', () => {
    const bot = PongBot.fromEnv({});
    expect(bot.config.difficulty).toBe('normal');
    expect(vi.mocked(logger.warn)).not.toHaveBeenCalled();
  });

  it('valid PONG_BOT_DIFFICULTY=easy → returns easy bot', () => {
    const bot = PongBot.fromEnv({ PONG_BOT_DIFFICULTY: 'easy' });
    expect(bot.config.difficulty).toBe('easy');
  });

  it('valid PONG_BOT_DIFFICULTY=hard → returns hard bot', () => {
    const bot = PongBot.fromEnv({ PONG_BOT_DIFFICULTY: 'hard' });
    expect(bot.config.difficulty).toBe('hard');
  });

  it('invalid PONG_BOT_DIFFICULTY → defaults to normal + logger.warn once', () => {
    const bot = PongBot.fromEnv({ PONG_BOT_DIFFICULTY: 'ultra' });
    expect(bot.config.difficulty).toBe('normal');
    expect(vi.mocked(logger.warn)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('pong:bot'),
      expect.objectContaining({ value: 'ultra' }),
    );
  });
});

describe('PongBot — re-prediction (freeze regression)', () => {
  it('re-predicts after a re-serve with unchanged vx sign (bot miss → frozen bot regression)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    // Ball heading right toward p2 (slot 2), near the bottom of the field.
    const game = makeGame({
      ball: { x: 400, y: 450, vx: 300, vy: 0, speed: 300 },
    });

    // Approach 1: reaction at t=0, first emission at t=200ms.
    bot.computeInput(game, 0n);
    const first = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(first).not.toBeNull();
    // Prediction tracks the ball near y=450 (clamped to paddle range top 460).
    expect(first!.paddleY).toBeGreaterThan(FIELD_HEIGHT / 2);

    // Bot missed → point → re-serve. Ball resets to center height but keeps
    // the SAME vx sign (+300, toward the bot). This is the freeze scenario:
    // sign-based triggers never fire again.
    game.ball = { x: 400, y: 50, vx: 300, vy: 0, speed: 300 };

    // t=500ms — bot must re-predict and emit a target near the NEW ball Y.
    // Tolerance is one full paddle height: gaussian noise (σ ≈ 25 for normal)
    // can legitimately push the target that far; the frozen-bot regression
    // emitted a stale target ~375-410 units away.
    const second = bot.computeInput(game, BigInt(500 * 1_000_000));
    expect(second).not.toBeNull();
    expect(Math.abs(second!.paddleY - 50)).toBeLessThanOrEqual(PADDLE_HEIGHT);
  });

  it('keeps the same target while the ball is static (no jitter between emissions)', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame();

    bot.computeInput(game, 0n);
    const r1 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r1).not.toBeNull();

    // Re-predict throttle elapsed but ball did NOT move → target unchanged.
    const r2 = bot.computeInput(game, BigInt(400 * 1_000_000));
    expect(r2).not.toBeNull();
    expect(r2!.paddleY).toBe(r1!.paddleY);
  });
});

describe('PongBot — aim error reuse across re-predictions (R3-bot-noise-redraw)', () => {
  it('same geometry returns the same target: the aim error is drawn once per approach', () => {
    const bot = new PongBot({ difficulty: 'normal' });
    const game = makeGame(); // ball at y=250 heading right

    bot.computeInput(game, 0n); // approach start: aim error drawn
    const r1 = bot.computeInput(game, BigInt(200 * 1_000_000));
    expect(r1).not.toBeNull();
    const t1 = r1!.paddleY;

    // Mid-approach the ball's geometry changes (e.g. wall bounce).
    game.ball = { x: 500, y: 100, vx: 300, vy: 0, speed: 300 };
    const r2 = bot.computeInput(game, BigInt(400 * 1_000_000));
    expect(r2).not.toBeNull();

    // The geometry returns to the original: the target must return to t1.
    // With a fresh noise draw per re-prediction this fails (t3 drifts).
    game.ball = { x: 400, y: 250, vx: 300, vy: 0, speed: 300 };
    const r3 = bot.computeInput(game, BigInt(600 * 1_000_000));
    expect(r3).not.toBeNull();
    expect(r3!.paddleY).toBe(t1);
  });
});
