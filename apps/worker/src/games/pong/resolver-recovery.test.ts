/**
 * PongResolver recovery tests — crash-recovery idempotency, abort signal,
 * drain(), and Cat-F timing assertions (T17 Part 3).
 *
 * Split from resolver-resilience.test.ts to stay within the 400-LoC file budget.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { TypedEventBus } from '../../infra/event-bus.js';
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
  return {
    getDuel: vi.fn().mockReturnValue(duel),
    setPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
  };
}

function makeDrawSeedService() {
  return {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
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

// ── Crash-recovery idempotency (Cat-F.1) ─────────────────────────────────────

describe('PongResolver — crash-recovery idempotency', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('Cat-F.1a: second resolve() on same duelId after first succeeded + duelState=RESOLVED → skip, no second on-chain call', async () => {
    const creator = mockDuelCreator();
    // Mock state: first call returns ACTIVE, subsequent calls return RESOLVED
    let callCount = 0;
    const state = {
      getDuel: vi.fn().mockImplementation(() => {
        callCount++;
        return {
          duelId: DUEL_ID,
          player1: PLAYER_A,
          player2: PLAYER_B,
          status: callCount === 1 ? 'ACTIVE' : 'RESOLVED',
        };
      }),
      setPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
    };
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // First resolve — state is ACTIVE → should call resolveSkillDuel
    await resolver.resolve(makeResult({ winner: PLAYER_A }));
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);

    // Second resolve — state is now RESOLVED → idempotency guard fires
    await resolver.resolve(makeResult({ winner: PLAYER_A }));
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1); // no second call
  });

  it('Cat-F.1b: second resolve() without duelState update → DuelNotActive from contract → WARNING, no FATAL, no further retries', async () => {
    const creator = mockDuelCreator();
    // First call succeeds; second call gets DuelNotActive revert
    creator.resolveSkillDuel
      .mockResolvedValueOnce('0xtxhash' as `0x${string}`)
      .mockRejectedValueOnce(new Error('reverted: DuelNotActive'));

    // State always returns ACTIVE (simulates state not yet updated from first resolve)
    const state = mockDuelState({ status: 'ACTIVE' });
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // First resolve succeeds
    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    // Second resolve — state still ACTIVE, contract reverts DuelNotActive
    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(2);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:duel_not_active'),
      expect.any(Object),
    );
    expect(vi.mocked(logger.error)).not.toHaveBeenCalledWith(
      expect.stringContaining('pong:resolution_exhausted'),
      expect.any(Object),
    );
  });
});

// ── Abort signal / stop() during retry backoff (H4) ──────────────────────────

describe('PongResolver — abort signal during backoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('H4: stop() called during backoff → in-flight resolve aborts, no further DuelCreator calls', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('network timeout'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );
    const bus = new TypedEventBus();
    resolver.start(bus);

    bus.emit('PongGameEnded', makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(0); // Allow attempt 1 to execute and fail

    // Advance partially into backoff (attempt 1 backoff: 800-1200ms jitter window)
    await vi.advanceTimersByTimeAsync(500);
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1); // Only 1 attempt so far

    // stop() aborts the in-flight backoff sleep
    resolver.stop();
    await vi.advanceTimersByTimeAsync(2_000); // Advance past all possible backoff windows
    await vi.runAllTimersAsync();

    // No second attempt — aborter signal cancelled the sleep
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.info)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:aborted'),
      expect.any(Object),
    );
  });
});

// ── drain() (H4) ─────────────────────────────────────────────────────────────

describe('PongResolver — drain()', () => {
  it('drain() resolves after in-flight operations complete', async () => {
    vi.useRealTimers();
    const creator = mockDuelCreator();
    // Simulate a slow resolveSkillDuel that takes 50ms
    creator.resolveSkillDuel.mockImplementation(() => new Promise((r) => setTimeout(r, 50)));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // Start resolve (don't await) — let it run in background
    const resolvePromise = resolver.resolve(makeResult({ winner: PLAYER_A }));

    // drain() should wait for the in-flight resolve
    await resolver.drain(1000);
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();
  });

  it('drain() completes without warning when inflight resolves within timeout', async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // Start resolve — adds to inflight, takes 50ms
    const resolvePromise = resolver.resolve(makeResult({ winner: PLAYER_A }));

    // drain with generous timeout — should complete normally (no timeout warning)
    await resolver.drain(200);
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    // No drain timeout warning because the operation completed within the timeout
    expect(vi.mocked(logger.warn)).not.toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:drain_timeout'),
      expect.any(Object),
    );
    vi.useFakeTimers();
  });
});

// ── Retry timing assertions (Cat-F.2) ────────────────────────────────────────

describe('PongResolver — retry timing assertions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('Cat-F.2: attempt 2 does NOT fire before 800ms (below jitter minimum)', async () => {
    // Verifies that jitter backoff delays retry — the lower bound (800ms) must not be crossed early.
    // Upper-bound assertion is covered by T17-12 (3 retries complete within expected total time).
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('network error'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    const resolvePromise = resolver.resolve(makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(0); // Tick 0: attempt 1 fires and fails

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);

    // Advance to 799ms — strictly below the 800ms minimum backoff.
    // Attempt 2 MUST NOT have fired yet (jitter floor: base 1000ms - 20% = 800ms).
    await vi.advanceTimersByTimeAsync(799);
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);

    // Clean up by advancing well past all backoffs.
    await vi.advanceTimersByTimeAsync(5_000);
    await resolvePromise;

    // All 3 retries ran (per T17-12 semantics).
    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(3);
  });
});
