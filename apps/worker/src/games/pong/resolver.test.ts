/**
 * PongResolver unit tests — on-chain settlement via operator nonce queue (T17).
 *
 * Core tests: idempotency guard, winner/draw routing, computeReplayHash
 * determinism and float normalization.
 *
 * Resilience tests (error handling, retries, sudden-death, event bus lifecycle)
 * live in resolver-resilience.test.ts to stay within the 400-LoC file budget.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import type { PongGameResult } from './resolver.js';

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

const DUEL_ID = 42n;
const SEED = 99999;

function mockDuelCreator() {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
    resolveSkillDuelDraw: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
  };
}

function mockDuelState(opts?: { status?: string; missing?: boolean }) {
  const duel = opts?.missing
    ? undefined
    : {
        duelId: DUEL_ID,
        player1: PLAYER_A,
        player2: PLAYER_B,
        status: opts?.status ?? 'ACTIVE',
      };
  return { getDuel: vi.fn().mockReturnValue(duel) };
}

function makeResult(overrides?: Partial<PongGameResult>): PongGameResult {
  return {
    duelId: DUEL_ID,
    winner: PLAYER_A,
    reason: 'points',
    replayLog: [],
    seed: SEED,
    timeRemainingMs: 30_000,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    ...overrides,
  };
}

// eslint-disable-next-line import/order
import { PongResolver } from './resolver.js';

// ── Idempotency ──────────────────────────────────────────────────────────────

describe('PongResolver — idempotency guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-01: status=RESOLVED → skip, no DuelCreator call', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState({ status: 'RESOLVED' });
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult());

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(creator.resolveSkillDuelDraw).not.toHaveBeenCalled();
  });

  it('T17-02: status=CANCELLED → skip, no DuelCreator call', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState({ status: 'CANCELLED' });
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult());

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });
});

// ── Winner / Draw routing ─────────────────────────────────────────────────────

describe('PongResolver — winner and draw routing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-03: ACTIVE + winner=PLAYER_A → resolveSkillDuel(duelId, 1, replayHash)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A, reason: 'points' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      1,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuelDraw).not.toHaveBeenCalled();
  });

  it('T17-04: ACTIVE + winner=PLAYER_B → resolveSkillDuel(duelId, 2, replayHash)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_B, reason: 'time' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(DUEL_ID, 2, expect.any(String));
  });

  it('T17-05: ACTIVE + winner=null + reason=draw → resolveSkillDuelDraw', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult({ winner: null, reason: 'draw' }));

    expect(creator.resolveSkillDuelDraw).toHaveBeenCalledTimes(1);
    expect(creator.resolveSkillDuelDraw).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });
});

// ── computeReplayHash ─────────────────────────────────────────────────────────

describe('PongResolver.computeReplayHash', () => {
  let resolver: PongResolver;

  beforeEach(() => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );
  });

  it('T17-06: empty replayLog → deterministic 0x hex (32 bytes)', () => {
    const hash1 = resolver.computeReplayHash([]);
    const hash2 = resolver.computeReplayHash([]);
    expect(hash1).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
  });

  it('T17-07: identical input → identical hash (determinism)', () => {
    const log = [
      { tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.5 },
      { tick: 2, playerSlot: 2 as const, sequenceNumber: 1, paddleY: 200.0 },
    ];
    expect(resolver.computeReplayHash(log)).toBe(resolver.computeReplayHash(log));
  });

  it('T17-08: paddleY=250.123456 vs paddleY=250.12 → same hash (normalization)', () => {
    // Math.round(250.123456 * 100) = Math.round(25012.3456) = 25012
    // Math.round(250.12 * 100) = Math.round(25012) = 25012
    const logA = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.123456 }];
    const logB = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.12 }];
    expect(resolver.computeReplayHash(logA)).toBe(resolver.computeReplayHash(logB));
  });

  it('T17-09: paddleY=250.124 vs paddleY=250.125 → DIFFERENT hash (precision boundary)', () => {
    // Math.round(25012.4) = 25012, Math.round(25012.5) = 25013 → different
    const logA = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.124 }];
    const logB = [{ tick: 1, playerSlot: 1 as const, sequenceNumber: 1, paddleY: 250.125 }];
    expect(resolver.computeReplayHash(logA)).not.toBe(resolver.computeReplayHash(logB));
  });
});
