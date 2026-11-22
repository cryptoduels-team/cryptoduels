/**
 * PongResolver resilience tests — error handling, retries, sudden-death,
 * winner-index guard, and event bus lifecycle (T17 Part 2).
 *
 * Split from resolver.test.ts to stay within the 400-LoC file budget.
 * Crash-recovery and timing tests live in resolver-recovery.test.ts.
 */

import { BaseError, ContractFunctionRevertedError } from 'viem';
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

/**
 * Build a mock ContractFunctionRevertedError that satisfies the structured
 * viem error walk path (BaseError.walk → ContractFunctionRevertedError → data.errorName).
 */
function makeRevertError(errorName: string): ContractFunctionRevertedError {
  const err = new BaseError('Contract reverted') as BaseError & ContractFunctionRevertedError;
  Object.setPrototypeOf(err, ContractFunctionRevertedError.prototype);
  (err as unknown as { data: { errorName: string } }).data = { errorName };
  return err as ContractFunctionRevertedError;
}

// ── Error handling ────────────────────────────────────────────────────────────

describe('PongResolver — error handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-10: NotSkillGame revert (structured viem error) → FATAL log, no retry', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(makeRevertError('NotSkillGame'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:not_skill_game'),
      expect.objectContaining({ severity: 'FATAL' }),
    );
  });

  it('T17-10b: NotSkillGame revert (legacy string error fallback) → FATAL log, no retry', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('reverted: NotSkillGame'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:not_skill_game'),
      expect.objectContaining({ severity: 'FATAL' }),
    );
  });

  it('T17-11: DuelNotActive revert (structured viem error) → WARNING log, no retry, silent return', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(makeRevertError('DuelNotActive'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:duel_not_active'),
      expect.any(Object),
    );
    expect(vi.mocked(logger.error)).not.toHaveBeenCalledWith(
      expect.stringContaining('pong:resolution_exhausted'),
      expect.any(Object),
    );
  });

  it('T17-11b: DuelNotActive revert (legacy string error fallback) → WARNING log, no retry', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('reverted: DuelNotActive'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:duel_not_active'),
      expect.any(Object),
    );
  });

  it('T17-12: generic revert → retries up to 3x (timing windows account for ±20% jitter)', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('network timeout'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    const resolvePromise = resolver.resolve(makeResult({ winner: PLAYER_A }));

    // Attempt 1 failed. Backoff: 1000ms base ±20% → [800ms, 1200ms]. Advance 1300ms (upper bound + margin).
    await vi.advanceTimersByTimeAsync(1_300);
    // Attempt 2 failed. Backoff: 2000ms base ±20% → [1600ms, 2400ms]. Advance 2500ms.
    await vi.advanceTimersByTimeAsync(2_500);
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(3);
  });

  it('T17-13: 3 retries exhausted → FATAL severity log', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('permanent failure'));
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    const p = resolver.resolve(makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(1_300);
    await vi.advanceTimersByTimeAsync(2_500);
    await p;

    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'pong:resolution_exhausted',
      expect.objectContaining({ severity: 'FATAL', duelId: DUEL_ID.toString() }),
    );
  });
});

// ── Sudden death ──────────────────────────────────────────────────────────────

describe('PongResolver — sudden death', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-14: sudden_death + winner=null → delegates to drawSeedService.requestDrawSeed', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(
      makeResult({ winner: null, reason: 'sudden_death', timeRemainingMs: 0, seed: SEED }),
    );

    expect(svc.requestDrawSeed).toHaveBeenCalledTimes(1);
    expect(svc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('T17-15: handleSeedStored resolves draw with on-chain seed (different seed → potentially different winner)', async () => {
    // The new draw-seed flow: handleSeedStored is called when DuelSeedStored arrives
    // on-chain. It calls drawSeedService.resolveDrawSeed(duelId, replayHash) which
    // ultimately resolves via the VRF seed. Different seeds can produce different winners.
    const creator = mockDuelCreator();
    const svc = makeDrawSeedService();
    const state = {
      getDuel: vi.fn().mockReturnValue({
        duelId: DUEL_ID,
        player1: PLAYER_A,
        player2: PLAYER_B,
        status: 'ACTIVE',
      }),
      setPendingDrawSeed: vi.fn(),
      getPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
      clearPendingDrawSeed: vi.fn(),
      getAllPendingDrawSeeds: vi.fn().mockReturnValue([]),
      getActiveDuels: vi.fn().mockReturnValue([]),
      pendingDrawSeedCount: 0,
    };
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // Seed A: 12345n
    const replayHash =
      '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash,
      requestedAt: Date.now(),
    });

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 12345n });

    expect(svc.resolveDrawSeed).toHaveBeenCalledWith(DUEL_ID, replayHash);

    // Seed B: 99999n — different seed, same replayHash
    // resolveDrawSeed is idempotent — calling it again is safe
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash,
      requestedAt: Date.now(),
    });

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 99999n });

    expect(svc.resolveDrawSeed).toHaveBeenCalledTimes(2);
  });

  it('T17-16: sudden_death with winner ≠ null routes to resolveSkillDuel (not draw-seed)', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(
      makeResult({ winner: PLAYER_A, reason: 'sudden_death', timeRemainingMs: 0 }),
    );

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      1,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(svc.requestDrawSeed).not.toHaveBeenCalled();
  });
});

// ── getWinnerIndex guard (H3: immediate FATAL, no retries) ───────────────────

describe('PongResolver — getWinnerIndex', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-17: winner address not in duel → immediate FATAL log, no DuelCreator calls', async () => {
    // H3: winnerIndex is hoisted BEFORE retry loop. Invariant violations do NOT retry.
    const ALIEN = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`;
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: ALIEN }));
    // No timer advancement needed — returns immediately without retrying.

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'pong:resolver:winner_index_mismatch',
      expect.objectContaining({ severity: 'FATAL' }),
    );
  });
});

// ── Event bus lifecycle ───────────────────────────────────────────────────────

describe('PongResolver — event bus lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-18: start(bus) subscribes → bus.emit(PongGameEnded) triggers resolve', async () => {
    const creator = mockDuelCreator();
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
    await vi.advanceTimersByTimeAsync(0);

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
  });

  it('T17-19: stop() unsubscribes → subsequent emits do NOT trigger resolve', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );
    const bus = new TypedEventBus();
    resolver.start(bus);
    resolver.stop();

    bus.emit('PongGameEnded', makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(0);

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('T17-20: stop() is idempotent', () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );
    const bus = new TypedEventBus();
    resolver.start(bus);
    resolver.stop();
    expect(() => resolver.stop()).not.toThrow();
    expect(bus.listenerCount('PongGameEnded')).toBe(0);
  });
});
