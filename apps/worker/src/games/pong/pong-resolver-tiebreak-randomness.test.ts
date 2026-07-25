/**
 * RED tests — Finding #1: Pong tiebreak predictable from public seed.
 *
 * Current bug (resolver.ts:104-108): `mulberry32(result.seed)` uses the
 * PUBLIC seed (broadcast in pong:game_start) for tiebreak — both players
 * can pre-compute the winner.
 *
 * Desired behavior: tiebreak MUST use crypto.getRandomValues at resolve
 * time, NOT the deterministic seed.
 *
 * NOTE: T17-15 in resolver-resilience.test.ts ("same seed → same winner
 * across runs") asserts the BUG behaviour and MUST be deleted/rewritten
 * when the fix is applied in resolver.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { logger } from '../../logger.js';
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

import { PongResolver } from './resolver.js';

const DUEL_ID = 42n;
const SEED = 99999;

function mockDuelCreator() {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
    resolveSkillDuelDraw: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
  };
}

function mockDuelState() {
  return {
    getDuel: vi.fn().mockReturnValue({
      duelId: DUEL_ID,
      player1: PLAYER_A,
      player2: PLAYER_B,
      status: 'ACTIVE',
    }),
  };
}

function makeResult(overrides?: Partial<PongGameResult>): PongGameResult {
  return {
    duelId: DUEL_ID,
    winner: null,
    reason: 'sudden_death',
    replayLog: [],
    seed: SEED,
    timeRemainingMs: 0,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    ...overrides,
  };
}

/**
 * Inject controlled bytes into the next crypto.getRandomValues call.
 * Returns the spy so tests can assert on call count.
 *
 * The resolver picks the winner via parity: byte % 2 === 0 → winnerIndex 1
 * (p1), byte % 2 !== 0 → winnerIndex 2 (p2). Tests use 0x00 to force p1 and
 * 0xff to force p2 — the assertion only cares that the WINNER tracks the
 * injected byte, not the public seed.
 */
function spyGetRandomValues(firstByte: number) {
  return vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((arr) => {
    if (arr instanceof Uint8Array || arr instanceof Uint32Array) {
      // Write the controlled byte into the first slot of whatever buffer shape
      // the implementation passes. We fill the rest to 0 so arithmetic is
      // deterministic regardless of how the implementer normalises the value.
      (arr as Uint8Array | Uint32Array).fill(0);
      (arr as Uint8Array)[0] = firstByte;
    }
    return arr;
  });
}

// ── Finding #1.1 ──────────────────────────────────────────────────────────────

describe('Pong tiebreak — winner determined by crypto.getRandomValues, NOT seed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  /**
   * RED: current code uses mulberry32(seed) → same seed → same winner
   * regardless of what getRandomValues returns.
   *
   * After the fix: injecting "pick p2" bytes must produce p2; injecting
   * "pick p1" bytes must produce p1 — with IDENTICAL seed in both runs.
   */
  it('SD-1: same seed + "pick p2" bytes → p2 wins; same seed + "pick p1" bytes → p1 wins', async () => {
    // Run A: inject high byte → should produce p2 winner
    const creatorA = mockDuelCreator();
    const stateA = mockDuelState();
    const resolverA = new PongResolver(
      creatorA as unknown as import('../../duels/creator.js').DuelCreator,
      stateA as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const spyA = spyGetRandomValues(0xff); // 0xff → roll >= 0.5 → p2
    await resolverA.resolve(makeResult({ seed: SEED }));
    spyA.mockRestore();

    const winnerIndexA = creatorA.resolveSkillDuel.mock.calls[0]?.[1] as 1 | 2;

    // Run B: inject low byte → should produce p1 winner
    const creatorB = mockDuelCreator();
    const stateB = mockDuelState();
    const resolverB = new PongResolver(
      creatorB as unknown as import('../../duels/creator.js').DuelCreator,
      stateB as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const spyB = spyGetRandomValues(0x00); // 0x00 → roll < 0.5 → p1
    await resolverB.resolve(makeResult({ seed: SEED }));
    spyB.mockRestore();

    const winnerIndexB = creatorB.resolveSkillDuel.mock.calls[0]?.[1] as 1 | 2;

    // SAME seed but different injected bytes → winners MUST differ.
    // On current (buggy) code, mulberry32(SEED) always produces the same
    // float → same winner → this assertion FAILS → test is RED.
    expect(winnerIndexA).toBe(2);
    expect(winnerIndexB).toBe(1);
    expect(winnerIndexA).not.toBe(winnerIndexB);
  });
});

// ── Finding #1.2 ──────────────────────────────────────────────────────────────

describe('Pong tiebreak — crypto.getRandomValues invoked at resolve time', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  /**
   * RED: current code NEVER calls crypto.getRandomValues on the tiebreak
   * path (it calls mulberry32 instead). The spy must record ≥ 1 call after
   * the fix.
   *
   * Implementation note: cryptoRandomFloat() already calls getRandomValues
   * for retry jitter (resolver.ts:262), but since resolveSkillDuel resolves
   * successfully here (first attempt), the retry path is never hit — so any
   * spy calls come exclusively from the tiebreak.
   */
  it('SD-2: crypto.getRandomValues is called during sudden_death tiebreak', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');

    await resolver.resolve(makeResult({ winner: null, reason: 'sudden_death' }));

    // Assert before mockRestore — mockRestore clears call history.
    // RED on current code: current path uses mulberry32(seed), never calls
    // getRandomValues for the tiebreak → spy call count = 0 → fails.
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  /**
   * Baseline: on a non-tiebreak result (winner already known), getRandomValues
   * is NOT called (no tiebreak logic runs, no retry jitter since first attempt
   * succeeds).
   */
  it('SD-2b: crypto.getRandomValues is NOT called when winner is already set', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');

    await resolver.resolve(makeResult({ winner: PLAYER_A, reason: 'points' }));

    spy.mockRestore();

    // GREEN on current code — no tiebreak, no jitter (first attempt succeeds).
    expect(spy).not.toHaveBeenCalled();
  });
});

// ── Finding #1.3 ──────────────────────────────────────────────────────────────

describe('Pong tiebreak — audit log does not expose seed as randomness source', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  /**
   * RED: current code logs `seed` as the randomness input in the
   * pong:sudden_death_winner entry. After the fix the log must NOT include
   * a `seed` field in a way that implies it was used as the random input.
   *
   * Acceptable post-fix forms:
   *   - `seed` field is absent from the log payload, OR
   *   - a new field (e.g., `randomByte`, `entropySource`) replaces it to
   *     accurately describe what was used.
   *
   * We assert the log payload does NOT contain { seed: <number> } as the
   * only randomness descriptor. Current code logs `{ seed: result.seed, roll, ... }`
   * — which is the misleading form this test rejects.
   */
  it('SD-3: pong:sudden_death_winner log does not identify seed as the randomness input', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult({ winner: null, reason: 'sudden_death', seed: SEED }));

    const calls = vi.mocked(logger.info).mock.calls;
    const sdLog = calls.find((c) => c[0] === 'pong:sudden_death_winner');

    expect(sdLog).toBeDefined();

    const payload = sdLog?.[1] as Record<string, unknown>;

    // RED: current code sets `roll` derived from mulberry32(seed), which is
    // pre-computable. After the fix, either `seed` disappears from the
    // payload or the payload gains a field proving crypto randomness was used.
    //
    // The assertion below fails on current code because `payload.seed` equals
    // SEED (99999) — the pre-computable game seed is logged as if it were the
    // randomness source.
    expect(payload).not.toMatchObject({ seed: SEED });
  });
});
