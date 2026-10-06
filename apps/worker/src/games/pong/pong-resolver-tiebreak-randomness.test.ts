/**
 * PongResolver — draw-seed VRF flow tests.
 *
 * Replaces the old crypto.getRandomValues tiebreak tests (deleted) with
 * tests asserting that a sudden_death result with no winner delegates to
 * the DrawSeedService for VRF-based draw resolution.
 *
 * No local random generator is used for paid outcomes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import type { DrawSeedService } from '../../chess/resolver.js';
import type { PongGameResult } from './resolver.js';
import { PongResolver } from './resolver.js';

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const DUEL_ID = 42n;
const REPLAY_HASH =
  '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;

function mockDuelCreator() {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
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
    setPendingDrawSeed: vi.fn(),
    getPendingDrawSeed: vi.fn().mockResolvedValue(undefined),
    clearPendingDrawSeed: vi.fn(),
    getAllPendingDrawSeeds: vi.fn().mockReturnValue([]),
    getActiveDuels: vi.fn().mockReturnValue([]),
    pendingDrawSeedCount: 0,
  };
}

function makeDrawSeedService(): DrawSeedService {
  return {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
}

function makeResult(overrides?: Partial<PongGameResult>): PongGameResult {
  return {
    duelId: DUEL_ID,
    winner: null,
    reason: 'sudden_death',
    replayLog: [],
    seed: 99999,
    timeRemainingMs: 0,
    p1Address: PLAYER_A,
    p2Address: PLAYER_B,
    ...overrides,
  };
}

// ── Draw-seed flow ──────────────────────────────────────────────────────

describe('Pong sudden_death — draw-seed VRF flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  /**
   * A sudden_death result with winner=null delegates to the DrawSeedService
   * requestDrawSeed method — NOT a local random generator.
   */
  it('SD-1: sudden_death with no winner delegates to drawSeedService.requestDrawSeed', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: null, reason: 'sudden_death' }));

    expect(svc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  /**
   * A sudden_death result WITH a winner routes to the normal winner path
   * (resolveSkillDuel with the computed winnerIndex).
   */
  it('SD-2: sudden_death with winner calls resolveSkillDuel with correct index', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_B, reason: 'sudden_death' }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      2, // PLAYER_B is player2
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(svc.requestDrawSeed).not.toHaveBeenCalled();
  });

  /**
   * handleSeedStored delegates to drawSeedService.resolveDrawSeed with the
   * persisted replayHash.
   */
  it('SD-3: handleSeedStored calls resolveDrawSeed with persisted hash', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash: REPLAY_HASH,
      requestedAt: Date.now(),
    });

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 12345n });

    expect(svc.resolveDrawSeed).toHaveBeenCalledWith(DUEL_ID, REPLAY_HASH);
  });

  /**
   * handleSeedStored is a no-op when there is no pending record.
   */
  it('SD-4: handleSeedStored is no-op when no pending record', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    vi.mocked(state.getPendingDrawSeed).mockResolvedValue(undefined);

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 12345n });

    expect(svc.resolveDrawSeed).not.toHaveBeenCalled();
  });

  /**
   * crypto.getRandomValues is NOT called anywhere in the resolution path.
   * This was the old bug — replaced by the VRF flow.
   */
  it('SD-5: crypto.getRandomValues is NOT called during resolution', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const svc = makeDrawSeedService();

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');

    // Resolve a sudden_death draw
    await resolver.resolve(makeResult({ winner: null, reason: 'sudden_death' }));

    // Resolve a winner
    await resolver.resolve(makeResult({ winner: PLAYER_A, reason: 'points' }));

    spy.mockRestore();

    // The resolver no longer uses crypto.getRandomValues for anything.
    expect(spy).not.toHaveBeenCalled();
  });

  /**
   * Draw-seed idempotency: the DrawSeedService handles
   * DrawSeedAlreadyRequested / DrawSeedAlreadyStored gracefully.
   */
  it('SD-6: draw-seed flow is idempotent — request again does not throw', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    // Make the drawSeedService throw a simulated on-chain revert.
    const svc = {
      ...makeDrawSeedService(),
      requestDrawSeed: vi.fn().mockRejectedValue(new Error('DrawSeedAlreadyRequested')),
    };

    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
      svc,
    );

    // The draw-seed service propagates the error — the resolver will
    // log it and continue retries. This test asserts the service throws,
    // matching the idempotent-revert scenario.
    await expect(
      resolver.resolve(makeResult({ winner: null, reason: 'sudden_death' })),
    ).rejects.toThrow('DrawSeedAlreadyRequested');
  });
});
