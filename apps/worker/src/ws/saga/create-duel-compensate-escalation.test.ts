/**
 * D4: CompensationEscalation event emission — VERIFIED.
 *
 * D4.1 — compensate() with partial failure (clearDuel ok, notifyPlayers throw)
 *         → emits CompensationEscalation at the bus with accumulated errors.
 *         IMPLEMENTED at create-duel-compensate.ts (notifyOrRequeueErrors path).
 * D4.3 — bus that throws on emit does NOT break compensate (try/catch around emit).
 *         IMPLEMENTED at create-duel-compensate.ts (bus emit wrapped in try/catch).
 *
 * The saga catch-all escalation (the pre-ADR-0036 "D4.2" block) is pinned by
 * T6.1/T6.2 in create-duel-saga.test.ts and was removed here as a duplicate.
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

    // VERIFIED: compensate() emits CompensationEscalation at the bus
    // with accumulated errors from failed steps (notify, requeue, etc.).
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
