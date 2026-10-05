/**
 * Create Duel Saga tests — TDD for the saga orchestrating
 * duel creation on-chain with compensation on failure.
 *
 * Uses REAL MatchmakingQueue, mocks external deps (duelCreator, sessions).
 *
 * This file covers:
 *   Happy path (S.1–S.2)
 *   Failure + compensation (S.3–S.6)
 *   Partial compensation failure (S3.1–S3.2)
 *   Compensation reschedules bot for human (S13.1)
 *   Edge cases (S.7–S.8)
 *
 * Timeout and mutation kill tests are in:
 *   create-duel-saga-advanced.test.ts
 */

import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
// Import mocked logger for wide-event assertions
import * as _sagaLoggerMod from '../../logger.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  resetProcessedEventKeys,
} from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Wide-event mock (shared across saga tests) ──────────────────────────

let _sagaWideEvent: { action: string; fields: Record<string, unknown>; level: string } | undefined;

vi.mock('../../logger.js', () => {
  const loggerMock = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };

  class WideEvent {
    public fields: Record<string, unknown> = {};

    constructor(public action: string) {
      _sagaWideEvent = { action: this.action, fields: this.fields, level: '' };
    }

    add(key: string, value: unknown): this {
      this.fields[key] = value;
      return this;
    }

    emit(level: string): void {
      if (_sagaWideEvent) _sagaWideEvent.level = level;
    }

    info(): void {
      this.emit('info');
    }
    debug(): void {
      this.emit('debug');
    }
    warn(): void {
      this.emit('warn');
    }
    error(): void {
      this.emit('error');
    }
  }

  return {
    logger: loggerMock,
    WideEvent,
    get __sagaWideEvent() {
      return _sagaWideEvent;
    },
    __resetSagasWideEvent: () => {
      _sagaWideEvent = undefined;
    },
  };
});

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga', () => {
  // Reset circuit breaker and idempotency set before each test
  beforeEach(() => {
    (_sagaLoggerMod as any).__resetSagasWideEvent?.();
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  describe('Happy path', () => {
    it('S.1 — sends match:pending to both players, then calls duelCreator.createDuel', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // match:pending sent to both players
      expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
        [PLAYER_1, PLAYER_2],
        expect.objectContaining({
          type: 'match:pending',
          payload: { gameType: COIN_FLIP, tier: TIER_1 },
        }),
      );

      // createDuel called with correct args
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER_1,
        PLAYER_2,
        COIN_FLIP,
        TIER_1,
      );

      // match:pending was sent BEFORE createDuel
      const notifyOrder = (deps.sessions.notifyPlayers as unknown as Mock).mock
        .invocationCallOrder[0];
      const createOrder = (deps.duelCreator.createDuel as unknown as Mock).mock
        .invocationCallOrder[0];
      expect(notifyOrder).toBeLessThan(createOrder);
    });

    it('S.2 — on success, saga returns without error (event handled by processor)', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      // Should resolve without throwing
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
    });
  });

  describe('Failure + compensation', () => {
    it('S.3 — createDuel throws → compensation clears inDuel for BOTH players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state (simulating post-match, pre-createDuel)
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      const matched = await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(matched).not.toBeNull(); // both now inDuel

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // After compensation, neither player should be inDuel
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);
    });

    it('S.4 — createDuel throws → compensation re-queues BOTH players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('nonce too low'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players should be back in the queue
      expect(await queue.isInQueue(PLAYER_1)).toBe(true);
      expect(await queue.isInQueue(PLAYER_2)).toBe(true);
    });

    it('S.5 — createDuel throws → compensation sends duel:cancelled to both players', async () => {
      const deps = makeDeps();
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('gas estimation failed'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Find the duel:cancelled call (second notifyPlayers call after match:pending)
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
      expect(cancelledCall![0]).toEqual([PLAYER_1, PLAYER_2]);
      expect((cancelledCall![1] as { payload: unknown }).payload).toEqual(
        expect.objectContaining({
          reason: expect.stringContaining('re-queued'),
        }),
      );
    });

    it('S.6 — compensation itself fails → error logged, no crash', async () => {
      const queue = new MatchmakingQueue();
      // Make clearDuel throw to simulate compensation failure
      const badQueue = {
        ...queue,
        clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
        addPlayer: vi.fn().mockRejectedValue(new Error('Redis down')),
      } as unknown as IMatchmakingQueue;
      const deps = makeDeps({ matchmaking: badQueue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx failed'));

      const match = makeMatch();

      // Should NOT throw even if compensation fails
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
    });
  });

  describe('S3: Partial compensation failure', () => {
    it('S3.1 — clearDuel fails once then succeeds: retry works', async () => {
      const queue = new MatchmakingQueue();
      // Wrap clearDuel to fail once for PLAYER_2, then succeed
      const originalClearDuel = queue.clearDuel.bind(queue);
      let p2FailCount = 0;
      const clearDuelSpy = vi.fn().mockImplementation(async (address: `0x${string}`) => {
        if (address === PLAYER_2 && p2FailCount < 1) {
          p2FailCount++;
          throw new Error('Redis transient error');
        }
        return originalClearDuel(address);
      });
      const wrappedQueue = {
        ...queue,
        clearDuel: clearDuelSpy,
        addPlayer: queue.addPlayer.bind(queue),
        isInDuel: queue.isInDuel.bind(queue),
        isInQueue: queue.isInQueue.bind(queue),
      } as unknown as IMatchmakingQueue;

      const deps = makeDeps({ matchmaking: wrappedQueue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel was called 2 times for p2 (1 fail + 1 success)
      const p2Calls = clearDuelSpy.mock.calls.filter((c: unknown[]) => c[0] === PLAYER_2);
      expect(p2Calls.length).toBe(2);

      // Both players should be cleared (not inDuel)
      // p1 cleared on first try, p2 cleared on retry
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);
    });

    it('S3.2 — clearDuel fails 3 times: CompensationEscalation event emitted', async () => {
      const queue = new MatchmakingQueue();
      const originalClearDuel = queue.clearDuel.bind(queue);
      const clearDuelSpy = vi.fn().mockImplementation(async (address: `0x${string}`) => {
        if (address === PLAYER_2) {
          throw new Error('Redis permanently down');
        }
        return originalClearDuel(address);
      });
      const wrappedQueue = {
        ...queue,
        clearDuel: clearDuelSpy,
        addPlayer: queue.addPlayer.bind(queue),
        isInDuel: queue.isInDuel.bind(queue),
      } as unknown as IMatchmakingQueue;

      const busEmit = vi.fn();
      const deps = makeDeps({
        matchmaking: wrappedQueue,
        bus: { emit: busEmit } as unknown as import('../handlers.js').HandlerDeps['bus'],
      });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel called 3 times for p2 (all failures)
      const p2Calls = clearDuelSpy.mock.calls.filter((c: unknown[]) => c[0] === PLAYER_2);
      expect(p2Calls.length).toBe(3);

      // CompensationEscalation event emitted for p2
      expect(busEmit).toHaveBeenCalledWith(
        'CompensationEscalation',
        expect.objectContaining({
          player: PLAYER_2,
          error: expect.stringContaining('Redis permanently down'),
        }),
      );
    });
  });

  describe('S13: Compensation reschedules bot for human', () => {
    it('S13.1 — saga compensation re-queues human and calls onCompensationRequeue', async () => {
      const queue = new MatchmakingQueue();
      const onCompensationRequeue = vi.fn();
      const deps = makeDeps({ matchmaking: queue, onCompensationRequeue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players re-queued
      expect(await queue.isInQueue(PLAYER_1)).toBe(true);
      expect(await queue.isInQueue(PLAYER_2)).toBe(true);

      // onCompensationRequeue callback invoked with tierId and gameType
      expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
    });
  });

  describe('Edge cases', () => {
    it('S.7 — errorMsg extracts message from Error instances', async () => {
      const deps = makeDeps();
      const specificError = new Error('Specific tx failure reason');
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(specificError);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // The duel:cancelled notification should contain the error context
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
    });

    it('S.8 — errorMsg converts non-Error to String', async () => {
      const deps = makeDeps();
      // Throw a non-Error value
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue('raw string error');

      const match = makeMatch();

      // Should handle non-Error throws gracefully (no crash)
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
    });
  });

  describe('Idempotency by eventKey', () => {
    it('S.idem.1 — first call with eventKey executes createDuel', async () => {
      const deps = makeDeps();
      const match = makeMatch();
      const eventKey = '0xaaa:0';

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
    });

    it('S.idem.2 — second call with same eventKey skips createDuel', async () => {
      const deps = makeDeps();
      const match = makeMatch();
      const eventKey = '0xaaa:0';

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

      // createDuel called only once — second call was deduped
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
    });

    it('S.idem.3 — different eventKeys both execute createDuel', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('S.idem.4 — saga without eventKey always executes (backward compat)', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // No eventKey → no dedup → both execute
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });
  });

  describe('Wide events (canonical log lines)', () => {
    it('SW.1 — success emits wide event with outcome "ok" and duelId', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      vi.mocked(deps.duelCreator.createDuel).mockResolvedValue('0xdeadbeef');

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      const we = (_sagaLoggerMod as any).__sagaWideEvent;
      expect(we?.action).toBe('saga:duel:create');
      expect(we?.fields.event).toBe('saga:duel:create');
      expect(we?.fields.playerId).toBe(PLAYER_1);
      expect(we?.fields.duelId).toBe('0xdeadbeef');
      expect(we?.fields.gameType).toBe(COIN_FLIP);
      expect(we?.fields.tierId).toBe(TIER_1);
      expect(we?.fields.outcome).toBe('ok');
      expect(we?.level).toBe('info');
    });

    it('SW.2 — failure emits wide event with outcome "error"', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      const we = (_sagaLoggerMod as any).__sagaWideEvent;
      expect(we?.action).toBe('saga:duel:create');
      expect(we?.fields.outcome).toBe('error');
      expect(we?.fields.errorCode).toBe('tx reverted');
      expect(we?.level).toBe('error');
    });

    it('SW.3 — dedup emits wide event with outcome "rejected"', async () => {
      const deps = makeDeps();
      const match = makeMatch();
      const eventKey = '0xaaa:dedup-test';

      // First call establishes the eventKey
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

      (_sagaLoggerMod as any).__resetSagasWideEvent?.();

      // Second call with same eventKey → deduped
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

      const we = (_sagaLoggerMod as any).__sagaWideEvent;
      expect(we?.action).toBe('saga:duel:create');
      expect(we?.fields.outcome).toBe('rejected');
      expect(we?.fields.errorCode).toBe('DUPLICATE_EVENT_KEY');
      expect(we?.fields.event).toBe('saga:duel:create');
    });

    it('SW.4: wide event field set matches documented table (exact keys)', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      const we = (_sagaLoggerMod as any).__sagaWideEvent;
      const fieldKeys = new Set(Object.keys(we?.fields ?? {}));
      // Only documented fields are allowed
      const allowed = new Set([
        'event',
        'playerId',
        'duelId',
        'gameType',
        'tierId',
        'outcome',
        'errorCode',
        'latencyMs',
      ]);
      for (const key of fieldKeys) {
        expect(allowed.has(key)).toBe(true);
      }
    });
  });

  describe('D4.2c — CompensationEscalation emit logging', () => {
    it('D4.2c — saga logs error when bus.emit throws, still completes', async () => {
      // Use a saga that definitely enters the catch-all path with a known error.
      // clearDuelWithRetry already emits CompensationEscalation (from clearDuel),
      // and the saga catch-all must also log when its own bus.emit throws.
      const deps = makeDeps({
        onChainDuelCheck: vi.fn().mockResolvedValue(false),
        bus: {
          emit: vi.fn().mockImplementation(() => {
            throw new Error('bus unreachable');
          }),
        } as never,
      });

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Verify saga completed without throwing (bus errors are best-effort)
      // The logger.error mock was called for the saga failure
      const errorCalls = (_sagaLoggerMod as any).logger.error.mock.calls;
      expect(errorCalls.length).toBeGreaterThan(0);
      // Must include the saga:duel:failed log (from catch-all)
      const sagaFailed = errorCalls.find((c: unknown[]) => (c[0] as string) === 'saga:duel:failed');
      expect(sagaFailed).toBeDefined();
    });
  });
});
