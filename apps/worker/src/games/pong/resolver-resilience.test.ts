/**
 * PongResolver resilience tests — error handling, retries, sudden-death,
 * winner-index guard, and event bus lifecycle (T17 Part 2).
 *
 * Split from resolver.test.ts to stay within the 400-LoC file budget.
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

// ── Error handling ────────────────────────────────────────────────────────────

describe('PongResolver — error handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  it('T17-10: NotSkillGame revert → FATAL log, no retry, no further DuelCreator calls', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('reverted: NotSkillGame'));
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(makeResult({ winner: PLAYER_A }));

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      expect.stringContaining('pong:resolver:not_skill_game'),
      expect.objectContaining({ severity: 'FATAL' }),
    );
  });

  it('T17-11: DuelNotActive revert → WARNING log, no retry, silent return', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('reverted: DuelNotActive'));
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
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

  it('T17-12: generic revert → retries up to 3x with exponential backoff (1s, 2s, 4s)', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('network timeout'));
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const resolvePromise = resolver.resolve(makeResult({ winner: PLAYER_A }));

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(3);
  });

  it('T17-13: 3 retries exhausted → FATAL severity log', async () => {
    const creator = mockDuelCreator();
    creator.resolveSkillDuel.mockRejectedValue(new Error('permanent failure'));
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const p = resolver.resolve(makeResult({ winner: PLAYER_A }));
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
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

  it('T17-14: sudden_death + winner=null → uses mulberry32(seed) to pick winner, calls resolveSkillDuel', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(
      makeResult({ winner: null, reason: 'sudden_death', timeRemainingMs: 0, seed: SEED }),
    );

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(1);
    expect(creator.resolveSkillDuelDraw).not.toHaveBeenCalled();
    const callArgs = creator.resolveSkillDuel.mock.calls[0];
    expect([1, 2]).toContain(callArgs![1]);
  });

  it('T17-15: sudden_death deterministic — same seed → same winner across runs', async () => {
    const winnerIndices: (1 | 2)[] = [];

    for (let i = 0; i < 3; i++) {
      const creator = mockDuelCreator();
      const state = mockDuelState();
      const resolver = new PongResolver(
        creator as unknown as import('../../duels/creator.js').DuelCreator,
        state as unknown as import('../../duels/state.js').DuelStateManager,
      );

      await resolver.resolve(
        makeResult({ winner: null, reason: 'sudden_death', timeRemainingMs: 0, seed: SEED }),
      );

      const callArgs = creator.resolveSkillDuel.mock.calls[0];
      winnerIndices.push(callArgs![1] as 1 | 2);
    }

    expect(winnerIndices[0]).toBe(winnerIndices[1]);
    expect(winnerIndices[1]).toBe(winnerIndices[2]);
  });

  it('T17-16: sudden_death emits audit log pong:sudden_death_winner', async () => {
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    await resolver.resolve(
      makeResult({ winner: null, reason: 'sudden_death', timeRemainingMs: 0 }),
    );

    expect(vi.mocked(logger.info)).toHaveBeenCalledWith(
      'pong:sudden_death_winner',
      expect.objectContaining({ duelId: DUEL_ID.toString() }),
    );
  });
});

// ── getWinnerIndex guard ──────────────────────────────────────────────────────

describe('PongResolver — getWinnerIndex', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('T17-17: winner address not in duel → throws (→ all 3 retries exhaust)', async () => {
    const ALIEN = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`;
    const creator = mockDuelCreator();
    const state = mockDuelState();
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );

    const p = resolver.resolve(makeResult({ winner: ALIEN }));
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    await p;

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'pong:resolution_exhausted',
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
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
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
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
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
    const resolver = new PongResolver(
      creator as unknown as import('../../duels/creator.js').DuelCreator,
      state as unknown as import('../../duels/state.js').DuelStateManager,
    );
    const bus = new TypedEventBus();
    resolver.start(bus);
    resolver.stop();
    expect(() => resolver.stop()).not.toThrow();
    expect(bus.listenerCount('PongGameEnded')).toBe(0);
  });
});
