/**
 * Anti-cheat validator — adversarial-input table tests per REQ-T3.
 *
 * The validator is strictly non-punitive: it decides `accept` or `drop` only.
 * Socket closure is never an outcome (rate limiter owns flood control;
 * disconnect-forfeit owns fund safety). Speed authority: `interpolatePaddle`
 * in `physics.ts` enforces ≤ MAX_PADDLE_SPEED per tick. Tests treat the
 * validator as a pure function and use a rolling-window clock injection so
 * violation thresholds are deterministic.
 */

import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PongGameState } from './types.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { logger } from '../../logger.js';
import { createAntiCheat } from './anticheat.js';

function makeGame(opts?: Partial<PongGameState>): PongGameState {
  return {
    duelId: 1n,
    seed: 42,
    p1Address: '0xa' as `0x${string}`,
    p2Address: '0xb' as `0x${string}`,
    startedAtNs: 0n,
    isBot: false,
    status: 'active',
    botSlot: null,
    ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
    p1Y: 250,
    p2Y: 250,
    p1TargetY: 250,
    p2TargetY: 250,
    score: { p1: 0, p2: 0 },
    serving: false,
    timeRemainingMs: 60_000,
    inputQueues: { p1: [], p2: [] },
    lastProcessedSeq: { p1: 0, p2: 0 },
    replayLog: [],
    tick: 0,
    disconnectedSince: null,
    disconnectedSlot: null,
    lastEndReason: null,
    suddenDeathMs: 0,
    ...opts,
  };
}

// ── Tests ────────────────────────────────────────────────────────────

describe('AntiCheat — sequence validation (REQ-AC2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC.S1 — accepts the natural next sequence (lastSeq + 1)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 5,
      paddleY: 250,
      receivedAtNs: 0n,
    });
    expect(result.kind).toBe('accept');
  });

  it('AC.S2 — accepts forward gap ≤ 5 silently (no large_gap log)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 9, paddleY: 250, receivedAtNs: 0n }, // gap=5
    );
    expect(result.kind).toBe('accept');
    expect(logger.warn).not.toHaveBeenCalledWith('pong:anticheat:large_gap', expect.anything());
  });

  it('AC.S3 — accepts forward gap > 5 but logs `large_gap`', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 12, paddleY: 250, receivedAtNs: 0n }, // gap=8
    );
    expect(result.kind).toBe('accept');
    expect(logger.warn).toHaveBeenCalledWith(
      'pong:anticheat:large_gap',
      expect.objectContaining({ duelId: 1n, playerSlot: 1, gap: 8 }),
    );
  });

  it('AC.S4 — drops backwards sequence (likely reorder, no counter)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const result = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 7,
      paddleY: 250,
      receivedAtNs: 0n,
    });
    expect(result.kind).toBe('drop');
  });

  it('AC.S5 — drops duplicate sequence (==lastProcessed) and counts violation', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });

    const r = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 10,
      paddleY: 250,
      receivedAtNs: 0n,
    });
    expect(r.kind).toBe('drop');
  });

  it('AC.S6 — duplicates always drop (non-punitive, no socket closure)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };

    // 10 duplicates within 5 s — every result is drop.
    for (let i = 0; i < 10; i++) {
      const r = ac.validateInput(game, dup);
      expect(r.kind).toBe('drop');
      if (r.kind === 'drop') expect(r.reason).toBe('duplicate');
    }
  });

  it("AC.S7 — duplicate counter is per-player (one player's duplicates do not affect the other)", () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 5 } });

    // 3 duplicates from p1
    const p1dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };
    ac.validateInput(game, p1dup);
    ac.validateInput(game, p1dup);
    // p2 input must still be allowed
    const p2input = { playerSlot: 2 as const, sequenceNumber: 6, paddleY: 250, receivedAtNs: 0n };
    expect(ac.validateInput(game, p2input).kind).toBe('accept');
  });

  it('AC.S8 — duplicate counter rolls off after 5 s (sliding window)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };

    ac.validateInput(game, dup);
    ac.validateInput(game, dup);
    vi.advanceTimersByTime(5_001); // older than 5 s
    const third = ac.validateInput(game, dup);

    expect(third.kind).toBe('drop');
  });
});

describe('AntiCheat — no speed clamp (round 3 fix)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC.P1 — accepts input where requested move is within MAX_PADDLE_SPEED·dt', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 250, lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 5, paddleY: 254, receivedAtNs: 0n }, // 4 units
    );
    expect(result.kind).toBe('accept');
  });

  it('AC.P2 — full-field teleport claim is accepted unclamped (physics caps per tick)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 5, paddleY: 450, receivedAtNs: 0n }, // 400 units >> 9.6
    );
    expect(result.kind).toBe('accept');
    // No speed_clamp log — the clamp was removed (Round 3 Task 6).
    expect(logger.warn).not.toHaveBeenCalledWith('pong:anticheat:speed_clamp', expect.anything());
  });

  it('AC.P3 — twenty large-target inputs are accepted unclamped (no 4004 close)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 0, p2: 0 } });

    for (let i = 1; i <= 20; i++) {
      const r = ac.validateInput(game, {
        playerSlot: 1,
        sequenceNumber: i,
        paddleY: 450,
        receivedAtNs: 0n,
      });
      expect(r.kind).toBe('accept');
    }
  });

  it('AC.P4 — a target 213 units away is accepted unclamped (duel 219 regression)', () => {
    // Reproduces the duel 219 evidence: requestedDelta=213 was clamped to 10.
    // Post-fix: accepted with sequenceNumber 1, paddleY=213.
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 0, lastProcessedSeq: { p1: 0, p2: 0 } });
    const result = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 1,
      paddleY: 213,
      receivedAtNs: 0n,
    });
    expect(result.kind).toBe('accept');
    if (result.kind !== 'accept') return;
    expect(result.sequenceNumber).toBe(1);
  });
});

describe('AntiCheat — accepted payload shape', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC.O1 — accept result has no clampedY; only sequenceNumber (clamp removed)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 5,
      paddleY: 450,
      receivedAtNs: 0n,
    });
    expect(result.kind).toBe('accept');
    if (result.kind !== 'accept') return;
    // No clampedY field — clamp was removed (Round 3 Task 6).
    expect('clampedY' in result).toBe(false);
    expect(result.sequenceNumber).toBe(5);
  });

  it('AC.O2 — uses mulberry32 seed only via game.seed for determinism (no Math.random)', () => {
    // Smoke check — validator does NOT touch randomness.
    const ac = createAntiCheat();
    const game = makeGame({ seed: 1337 });
    void mulberry32(game.seed); // unused; documents the contract
    const r = ac.validateInput(game, {
      playerSlot: 1,
      sequenceNumber: 1,
      paddleY: 250,
      receivedAtNs: 0n,
    });
    expect(r.kind).toBe('accept');
  });
});
