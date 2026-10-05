/**
 * D4: CompensationEscalation event emission.
 *
 * D4.1 — compensate() with partial failure (clearDuel ok, notifyPlayers throw)
 *         → emits CompensationEscalation at the bus with accumulated errors.
 * D4.2 — saga catch-all (create-duel-saga.ts:354-358)
 *         → emits CompensationEscalation with the root error (not silent swallow).
 * D4.3 — bus that throws on emit does NOT break compensate (try/catch around emit).
 *
 * Current code:
 *   D4.1: compensate() logs errors (logger.error) but does NOT emit
 *         CompensationEscalation at the bus for partial failures in steps
 *         other than clearDuelWithRetry.
 *   D4.2: catch-all at line 354-358 only does logger.error — no bus emit.
 *   D4.3: compensate already catches errors around notifyPlayers, so it
 *         completes. But if the bus.emit INSIDE compensate (not clearDuelWithRetry)
 *         throws, the error should still not propagate.
 *
 * Debt: tech-debts-ask → D4 CompensationEscalation
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { compensate } from './create-duel-compensate.js';

// ── D4.1: compensate emits CompensationEscalation on partial failure ──

describe('D4.1 — compensate emits CompensationEscalation on partial failure', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D4.1 — clearDuel ok but notifyPlayers throws → emits CompensationEscalation with errors', async () => {
    const queue = new MatchmakingQueue();
    const busEmit = vi.fn();

    const deps = {
      duelCreator: {
        createDuel: vi.fn().mockRejectedValue(new Error('on-chain failure')),
      },
      matchmaking: queue,
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('notifyPlayers network error');
        }),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      redis: {},
    };

    await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failure'),
    );

    // DESIRED: compensate() must emit CompensationEscalation at the bus
    // with accumulated errors from failed steps (notify, requeue, etc.).
    // Current code: only logs via logger.error — no bus emit for these errors.
    const escalationEvents = busEmit.mock.calls.filter(
      (call: unknown[]) => (call[0] as string) === 'CompensationEscalation',
    );

    expect(escalationEvents.length).toBeGreaterThan(0);

    // Each event must have accumulated error info.
    for (const call of escalationEvents) {
      const payload = call[1] as Record<string, unknown>;
      expect(payload).toHaveProperty('errors');
      expect(Array.isArray(payload.errors)).toBe(true);
      expect((payload.errors as Array<unknown>).length).toBeGreaterThan(0);
    }
  });
});

// ── D4.2: saga catch-all emits CompensationEscalation ─────────────────

describe('D4.2 — saga catch-all emits CompensationEscalation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D4.2a — saga catch-all emits CompensationEscalation with root error', async () => {
    const sagaMod = await import('./create-duel-saga.js');
    sagaMod.resetDuelCircuitBreaker();
    sagaMod.resetProcessedEventKeys();

    const queue = new MatchmakingQueue();
    const busEmit = vi.fn();

    const deps = {
      duelCreator: {
        createDuel: vi.fn().mockRejectedValue(new Error('root cause: RPC timeout')),
        txHash: undefined,
      },
      matchmaking: queue,
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      redis: {},
    };

    await sagaMod.createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // DESIRED: the saga catch-all (create-duel-saga.ts:354-358) must emit
    // CompensationEscalation with the root error.
    // Current code: only logger.error('saga:compensate:failed') — no emit.
    const escalationEvents = busEmit.mock.calls.filter(
      (call: unknown[]) => (call[0] as string) === 'CompensationEscalation',
    );

    expect(escalationEvents.length).toBeGreaterThan(0);
  });

  it('D4.2b — CompensationEscalation includes the root error message', async () => {
    const sagaMod = await import('./create-duel-saga.js');
    sagaMod.resetDuelCircuitBreaker();
    sagaMod.resetProcessedEventKeys();

    const rootError = 'root cause: contract revert';

    const queue = new MatchmakingQueue();
    const busEmit = vi.fn();

    const deps = {
      duelCreator: {
        createDuel: vi.fn().mockRejectedValue(new Error(rootError)),
        txHash: undefined,
      },
      matchmaking: queue,
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      redis: {},
    };

    await sagaMod.createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    const escalationEvents = busEmit.mock.calls.filter(
      (call: unknown[]) => (call[0] as string) === 'CompensationEscalation',
    );

    // At least one event should contain the root error.
    const hasRootError = escalationEvents.some((call: unknown[]) => {
      const payload = call[1] as Record<string, unknown>;
      return payload.error === rootError || String(payload.error).includes('root cause');
    });

    expect(hasRootError).toBe(true);
  });

  it('D4.2c — saga completes when bus.emit throws (no crash)', async () => {
    const sagaMod = await import('./create-duel-saga.js');
    sagaMod.resetDuelCircuitBreaker();
    sagaMod.resetProcessedEventKeys();

    const queue = new MatchmakingQueue();
    // bus.emit always throws — saga must NOT crash
    const busEmit = vi.fn().mockImplementation(() => {
      throw new Error('bus unreachable');
    });

    const deps = {
      duelCreator: {
        createDuel: vi.fn().mockRejectedValue(new Error('root cause: RPC timeout')),
        txHash: undefined,
      },
      matchmaking: queue,
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      redis: {},
    };

    // Saga must complete without throwing (bus error is best-effort)
    await expect(
      sagaMod.createDuelSaga(
        { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
        COIN_FLIP,
        TIER_1,
        deps as never,
      ),
    ).resolves.toBeUndefined();
  });
});

// ── D4.3: bus throw does NOT break compensate ────────────────────────

describe('D4.3 — bus emit throw does NOT break compensate', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D4.3 — compensate completes even if compensation-specific bus.emit throws', async () => {
    const queue = new MatchmakingQueue();
    const busEmit = vi.fn().mockImplementation((event: string, _payload: unknown) => {
      // The compensation-specific emit fails — compensate must swallow it
      // (D4.3) and leave the saga free to emit the root-error escalation.
      if (event === 'CompensationEscalation') {
        throw new Error('bus unreachable during CompensationEscalation emit');
      }
    });

    const deps = {
      duelCreator: {
        createDuel: vi.fn().mockRejectedValue(new Error('boom')),
      },
      matchmaking: queue,
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('notify error');
        }),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      redis: {},
    };

    // compensate must NOT propagate any bus error.
    await expect(
      compensate(
        { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
        COIN_FLIP,
        TIER_1,
        deps as never,
        new Error('boom'),
      ),
    ).resolves.toEqual({ p1Cleared: true, p2Cleared: true, escalated: false });
  });
});
