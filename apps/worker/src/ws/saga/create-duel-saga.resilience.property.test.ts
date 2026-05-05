/**
 * Property-based resilience invariants for `createDuelSaga` — executable
 * §1.5-§1.7 of `docs/WS-SAGA-CONSTITUTION.md`. Companion to
 * `create-duel-saga.property.test.ts` (lifecycle invariants 1-4).
 *
 * Properties covered here (resilience boundaries):
 *   INV-CircuitFastFail  — OPEN circuit blocks createDuel calls (fail-fast)
 *   INV-CompensationCB   — ≥1 successful re-queue → onCompensationRequeue fires
 *   INV-RetryEscalation  — exhausted clearDuel retries emit CompensationEscalation
 *
 * Mutation kill targets:
 *   - L229 LogicalOperator (`r1.success || r2.success` → `&&`) — INV-CompensationCB
 *   - L215/L216 BooleanLiteral (initial `{ success: false }`) — INV-CompensationCB boundary
 *   - Removing the bus.emit call in clearDuelWithRetry — INV-RetryEscalation
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  type SagaDeps,
} from './create-duel-saga.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

beforeEach(() => {
  resetDuelCircuitBreaker();
});

// ─── Shared fixtures (mirrored from saga property test) ───────────────

function makeMatch(
  p1 = PLAYER1,
  p2 = PLAYER2,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
): MatchResult {
  return { player1: p1, player2: p2, tierId, gameType };
}

type CreateDuelFn = SagaDeps['duelCreator']['createDuel'];
type NotifyPlayersFn = SagaDeps['sessions']['notifyPlayers'];
type BusEmitFn = (event: string, payload: Record<string, unknown>) => void;
type OnCompensationRequeueFn = (tierId: number, gameType: GameType) => void;

interface MakeDepsOpts {
  readonly matchmaking?: IMatchmakingQueue;
  readonly createDuel?: CreateDuelFn;
  readonly notifyPlayers?: NotifyPlayersFn;
  readonly bus?: { emit: BusEmitFn };
  readonly onCompensationRequeue?: OnCompensationRequeueFn;
}

function makeDeps(opts: MakeDepsOpts = {}): SagaDeps {
  const queue = opts.matchmaking ?? new MatchmakingQueue();
  const defaultCreateDuel: CreateDuelFn = vi
    .fn()
    .mockResolvedValue(
      '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
    ) as unknown as CreateDuelFn;
  return {
    matchmaking: queue,
    duelCreator: { createDuel: opts.createDuel ?? defaultCreateDuel },
    sessions: {
      notifyPlayers: opts.notifyPlayers ?? (vi.fn() as unknown as NotifyPlayersFn),
    },
    bus: opts.bus ?? { emit: vi.fn() as unknown as BusEmitFn },
    onCompensationRequeue: opts.onCompensationRequeue,
  };
}

// ─── INV-CircuitFastFail ───────────────────────────────────────────────
// Constitution §1.5 — when the breaker is OPEN (3 consecutive failures),
// the saga MUST NOT invoke duelCreator.createDuel. Protects against
// thundering-herd retries during chain degradation.

describe('INV-CircuitFastFail — OPEN circuit blocks createDuel calls', () => {
  it('after N consecutive failures, subsequent invocations skip createDuel AND still compensate', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 5 }), async (extraInvocations) => {
        resetDuelCircuitBreaker();
        const createDuel = vi.fn().mockRejectedValue(new Error('tx reverted'));
        const notifyPlayers = vi.fn();
        const deps = makeDeps({
          createDuel: createDuel as unknown as CreateDuelFn,
          notifyPlayers: notifyPlayers as unknown as NotifyPlayersFn,
        });

        // Trip the breaker (failureThreshold = 3).
        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);
        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);
        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        const callsAtOpen = createDuel.mock.calls.length;
        const cancelledAtOpen = notifyPlayers.mock.calls.filter(
          (c) => (c[1] as { type: string }).type === 'duel:cancelled',
        ).length;

        // Extra invocations while OPEN must NOT reach createDuel...
        for (let i = 0; i < extraInvocations; i++) {
          await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);
        }

        expect(createDuel.mock.calls.length).toBe(callsAtOpen);

        // ...AND must still compensate. Constitution §1.5 explicitly: the
        // CircuitOpenError is treated as any other failure → compensation
        // runs. A mutation that early-returns on circuit-open without
        // compensating would pass the call-count assertion but fail this.
        const cancelledAfter = notifyPlayers.mock.calls.filter(
          (c) => (c[1] as { type: string }).type === 'duel:cancelled',
        ).length;
        expect(cancelledAfter - cancelledAtOpen).toBe(extraInvocations);
      }),
      { numRuns: 10 },
    );
  });
});

// ─── INV-CompensationCB ────────────────────────────────────────────────
// Constitution §1.6 — at least ONE successful re-queue → onCompensationRequeue
// MUST fire so bot scheduler resumes. Mutation `||` → `&&` in `r1.success ||
// r2.success` would skip the callback when only one succeeds, leaving the
// surviving requeued player stuck in queue with no opponent.

describe('INV-CompensationCB — partial requeue still triggers bot reschedule', () => {
  it('exactly one of {p1, p2} requeue succeeds → onCompensationRequeue STILL fires', async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), async (p1ShouldSucceed) => {
        const queue = new MatchmakingQueue();
        const realAddPlayer = queue.addPlayer.bind(queue);
        let calls = 0;
        queue.addPlayer = vi.fn(async (addr, tier, game) => {
          calls++;
          const isFirst = calls === 1;
          if ((isFirst && p1ShouldSucceed) || (!isFirst && !p1ShouldSucceed)) {
            return realAddPlayer(addr, tier, game);
          }
          return {
            success: false as const,
            errorCode: 'ALREADY_IN_QUEUE' as const,
            errorMessage: 'simulated fail',
          };
        });

        const onCompensationRequeue = vi.fn();
        const deps = makeDeps({
          matchmaking: queue,
          createDuel: vi.fn().mockRejectedValue(new Error('tx reverted')) as unknown as CreateDuelFn,
          onCompensationRequeue: onCompensationRequeue as unknown as OnCompensationRequeueFn,
        });

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        // The mutation `||` → `&&` would make this fail in BOTH p1/p2-success
        // sub-scenarios.
        expect(onCompensationRequeue).toHaveBeenCalledTimes(1);
        expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
      }),
      { numRuns: 12 },
    );
  });

  it('BOTH addPlayer throw → onCompensationRequeue does NOT fire (initial flag preservation)', async () => {
    // Initial r1/r2 = { success: false }. Both addPlayer throws → defaults
    // persist → callback must NOT fire. Mutation flipping the boolean
    // literal (false → true) would break this.
    const queue = new MatchmakingQueue();
    queue.addPlayer = vi.fn(async () => {
      throw new Error('storage failed');
    });

    const onCompensationRequeue = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      createDuel: vi.fn().mockRejectedValue(new Error('tx reverted')) as unknown as CreateDuelFn,
      onCompensationRequeue: onCompensationRequeue as unknown as OnCompensationRequeueFn,
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    expect(onCompensationRequeue).not.toHaveBeenCalled();
  });
});

// ─── INV-RetryEscalation ───────────────────────────────────────────────
// Constitution §1.7 — exhausted clearDuel retries emit CompensationEscalation
// on the bus. Without escalation, a player stays inDuel forever silently.

describe('INV-RetryEscalation — exhausted clearDuel retries emit CompensationEscalation', () => {
  it('clearDuel always throws for both → exactly 2 escalation events emitted', async () => {
    const queue = new MatchmakingQueue();
    queue.clearDuel = vi.fn(async () => {
      throw new Error('Redis permanently down');
    });
    queue.addPlayer = vi.fn(async () => ({
      success: false as const,
      errorCode: 'ALREADY_IN_QUEUE' as const,
      errorMessage: 'unused',
    }));

    const busEmit = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      createDuel: vi.fn().mockRejectedValue(new Error('tx reverted')) as unknown as CreateDuelFn,
      bus: { emit: busEmit as unknown as BusEmitFn },
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // Strict count: one escalation per player. toHaveBeenCalled() would let
    // mutations that skip one branch pass.
    const escalations = busEmit.mock.calls.filter(
      (c) => c[0] === 'CompensationEscalation',
    );
    expect(escalations).toHaveLength(2);

    const players = escalations.map((c) => (c[1] as { player: string }).player);
    expect(players).toContain(PLAYER1);
    expect(players).toContain(PLAYER2);
  });

  it(
    'clearDuel succeeds on attempt N≤3 → NO escalation emitted',
    // Worst case (succeedAtAttempt=3) incurs 100ms+200ms backoff per player
    // × 2 players × 10 runs ≈ 6s. Default vitest testTimeout is 5s; bump
    // explicitly to avoid CI flake on slow runners.
    { timeout: 15_000 },
    async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 3 }), async (succeedAtAttempt) => {
        const queue = new MatchmakingQueue();
        const realClearDuel = queue.clearDuel.bind(queue);
        const attemptsByAddress = new Map<string, number>();
        queue.clearDuel = vi.fn(async (address: `0x${string}`) => {
          const n = (attemptsByAddress.get(address) ?? 0) + 1;
          attemptsByAddress.set(address, n);
          if (n < succeedAtAttempt) {
            throw new Error('transient redis');
          }
          return realClearDuel(address);
        });

        const busEmit = vi.fn();
        const deps = makeDeps({
          matchmaking: queue,
          createDuel: vi.fn().mockRejectedValue(new Error('tx reverted')) as unknown as CreateDuelFn,
          bus: { emit: busEmit as unknown as BusEmitFn },
        });

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        const escalations = busEmit.mock.calls.filter(
          (c) => c[0] === 'CompensationEscalation',
        );
        expect(escalations).toHaveLength(0);
      }),
      { numRuns: 10 },
    );
  },
  );
});
