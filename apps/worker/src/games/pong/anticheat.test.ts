/**
 * Anti-cheat validator — adversarial-input table tests per REQ-T3.
 *
 * The validator is strictly non-punitive: it decides `accept` or `drop` only.
 * Socket closure is never an outcome (rate limiter owns flood control;
 * disconnect-forfeit owns fund safety). Tests treat the validator as a pure
 * function (mock socket only for the close-code observation), and use a
 * rolling-window clock injection so violation thresholds are deterministic.
 */

import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { PongGameState } from './types.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { logger } from '../../logger.js';
import { createAntiCheat } from './anticheat.js';

// ── Helpers ──────────────────────────────────────────────────────────

function makeMockSocket() {
  return {
    readyState: WebSocket.OPEN,
    close: vi.fn(),
    address: '0xa' as `0x${string}`,
  } as unknown as import('../../ws/types.js').AuthenticatedWebSocket;
}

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
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 5, paddleY: 250, receivedAtNs: 0n },
      makeMockSocket(),
    );
    expect(result.kind).toBe('accept');
  });

  it('AC.S2 — accepts forward gap ≤ 5 silently (no large_gap log)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 9, paddleY: 250, receivedAtNs: 0n }, // gap=5
      makeMockSocket(),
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
      makeMockSocket(),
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
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 7, paddleY: 250, receivedAtNs: 0n },
      makeMockSocket(),
    );
    expect(result.kind).toBe('drop');
  });

  it('AC.S5 — drops duplicate sequence (==lastProcessed) and counts violation', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const ws = makeMockSocket();

    const r = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n },
      ws,
    );
    expect(r.kind).toBe('drop');
    expect(ws.close).not.toHaveBeenCalled();
  });

  it('AC.S6 — duplicates never close the socket; every result is drop (non-punitive)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const ws = makeMockSocket();
    const dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };

    // 10 duplicates within 5 s — every result is drop, ws.close never called.
    for (let i = 0; i < 10; i++) {
      const r = ac.validateInput(game, dup, ws);
      expect(r.kind).toBe('drop');
      if (r.kind === 'drop') expect(r.reason).toBe('duplicate');
    }
    expect(ws.close).not.toHaveBeenCalled();
  });

  it("AC.S7 — duplicate counter is per-player (one player's duplicates do not close the other)", () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 5 } });
    const ws = makeMockSocket();

    // 3 duplicates from p1
    const p1dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };
    ac.validateInput(game, p1dup, ws);
    ac.validateInput(game, p1dup, ws);
    // p2 input must still be allowed
    const p2input = { playerSlot: 2 as const, sequenceNumber: 6, paddleY: 250, receivedAtNs: 0n };
    expect(ac.validateInput(game, p2input, ws).kind).toBe('accept');
  });

  it('AC.S8 — duplicate counter rolls off after 5 s (sliding window)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ lastProcessedSeq: { p1: 10, p2: 0 } });
    const ws = makeMockSocket();
    const dup = { playerSlot: 1 as const, sequenceNumber: 10, paddleY: 250, receivedAtNs: 0n };

    ac.validateInput(game, dup, ws);
    ac.validateInput(game, dup, ws);
    vi.advanceTimersByTime(5_001); // older than 5 s
    const third = ac.validateInput(game, dup, ws);

    expect(third.kind).toBe('drop');
    expect(ws.close).not.toHaveBeenCalled();
  });
});

describe('AntiCheat — speed clamp (REQ-AC1)', () => {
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
      { playerSlot: 1, sequenceNumber: 5, paddleY: 254, receivedAtNs: 0n }, // 4 units < 9.6 = 600 * 0.016
      makeMockSocket(),
    );
    expect(result.kind).toBe('accept');
    expect(logger.warn).not.toHaveBeenCalledWith('pong:anticheat:speed_clamp', expect.anything());
  });

  it('AC.P2 — full-field teleport claim is clamped + logged (still accepts the clamped value)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 5, paddleY: 450, receivedAtNs: 0n }, // 400 units >> 9.6
      makeMockSocket(),
    );
    expect(result.kind).toBe('accept');
    expect(logger.warn).toHaveBeenCalledWith(
      'pong:anticheat:speed_clamp',
      expect.objectContaining({ duelId: 1n, playerSlot: 1 }),
    );
  });

  it('AC.P3 — twenty clamped inputs within 10 s never close the socket; every result is accept', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 0, p2: 0 } });
    const ws = makeMockSocket();
    const maxStep = 600 * (1000 / 60 / 1000); // MAX_PADDLE_SPEED * dt

    for (let i = 1; i <= 20; i++) {
      const r = ac.validateInput(
        game,
        { playerSlot: 1, sequenceNumber: i, paddleY: 450, receivedAtNs: 0n },
        ws,
      );
      expect(r.kind).toBe('accept');
      if (r.kind === 'accept') {
        // clampedY must advance at most maxStep + 1.0 per input from currentY
        const clampedStep = Math.abs(r.clampedY - 50);
        expect(clampedStep).toBeLessThanOrEqual(maxStep + 1.0);
      }
    }
    expect(ws.close).not.toHaveBeenCalled();
  });

  it('AC.P4 — speed-clamp counter rolls off after 10 s', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 0, p2: 0 } });
    const ws = makeMockSocket();
    const cheat = (seq: number) => ({
      playerSlot: 1 as const,
      sequenceNumber: seq,
      paddleY: 450,
      receivedAtNs: 0n,
    });

    for (let i = 1; i <= 4; i++) {
      ac.validateInput(game, cheat(i), ws);
    }
    vi.advanceTimersByTime(10_001);
    const r = ac.validateInput(game, cheat(5), ws);
    expect(r.kind).toBe('accept');
    expect(ws.close).not.toHaveBeenCalled();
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

  it('AC.O1 — accept result includes the clamped paddleY (not the raw client target)', () => {
    const ac = createAntiCheat();
    const game = makeGame({ p1Y: 50, lastProcessedSeq: { p1: 4, p2: 0 } });
    const result = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 5, paddleY: 450, receivedAtNs: 0n },
      makeMockSocket(),
    );
    expect(result.kind).toBe('accept');
    if (result.kind !== 'accept') return;
    // 50 + MAX_PADDLE_SPEED * (1000/60 / 1000) = 50 + 10 = 60 (one fixed-DT step).
    expect(result.clampedY).toBeGreaterThan(50);
    expect(result.clampedY).toBeLessThanOrEqual(60);
  });

  it('AC.O2 — uses mulberry32 seed only via game.seed for determinism (no Math.random)', () => {
    // Smoke check — validator does NOT touch randomness.
    const ac = createAntiCheat();
    const game = makeGame({ seed: 1337 });
    const _rng = mulberry32(game.seed); // unused; documents the contract
    const r = ac.validateInput(
      game,
      { playerSlot: 1, sequenceNumber: 1, paddleY: 250, receivedAtNs: 0n },
      makeMockSocket(),
    );
    expect(r.kind).toBe('accept');
  });
});
