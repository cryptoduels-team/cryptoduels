/**
 * Property-based invariant tests for `createDuelSaga` — executable §1.1-§1.4
 * of `docs/WS-SAGA-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Companion to `create-duel-saga.resilience.property.test.ts` (§1.5-§1.7),
 * `create-duel-saga.test.ts` (S.1-S.8 + MK-1..MK-8 example-based + mutation
 * kills), and `saga-circuit-breaker.test.ts` (C3.1-C3.5 breaker integration).
 *
 * Properties covered here (saga lifecycle proper):
 *   INV-Atomicity        — on ANY failure, both players land in pre-match state
 *   INV-Compensation     — every failure path runs compensation BEFORE returning
 *   INV-NoCrash          — saga NEVER propagates exceptions (always resolves)
 *   INV-NotifyOrdering   — match:pending precedes createDuel; cancelled only on fail
 *
 * REGRESSION (P1.4) — `match:pending` notify wrapped in try/catch. Original
 * counterexample: `INV-NoCrash` failed with `["tx reverted"]` because the
 * sync `notifyPlayers` call before the try block could throw. Fix at
 * `create-duel-saga.ts:130-140`. The property test is the permanent pin.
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

// Logger spy is the module-level mock; tests import { logger } below.
vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Re-import the mocked logger so tests can assert on calls. The factory at
// vi.mock above replaces every method with vi.fn(); cast through unknown to
// reveal the mock surface (mockClear, mock.calls) the test relies on.
const loggerModule = await import('../../logger.js');
const mockedLogger = loggerModule.logger as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

beforeEach(() => {
  resetDuelCircuitBreaker();
});

// ─── Shared fixtures (mirrored in resilience companion) ───────────────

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

// Typed mock helper: collapses the repeated `vi.fn() as unknown as T` cast.
// Pass an optional vi.fn() instance (already configured with .mockResolvedValue,
// .mockImplementation, etc.) when the test needs custom behavior.
function mockFn<T>(impl?: ReturnType<typeof vi.fn>): T {
  return (impl ?? vi.fn()) as unknown as T;
}

interface MakeDepsOpts {
  readonly matchmaking?: IMatchmakingQueue;
  readonly createDuel?: CreateDuelFn;
  readonly notifyPlayers?: NotifyPlayersFn;
  readonly bus?: { emit: BusEmitFn };
  readonly onCompensationRequeue?: OnCompensationRequeueFn;
  readonly config?: { sagaTimeoutMs?: number };
}

function makeDeps(opts: MakeDepsOpts = {}): SagaDeps {
  const queue = opts.matchmaking ?? new MatchmakingQueue();
  const defaultCreateDuel = mockFn<CreateDuelFn>(
    vi
      .fn()
      .mockResolvedValue(
        '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
      ),
  );
  return {
    matchmaking: queue,
    duelCreator: { createDuel: opts.createDuel ?? defaultCreateDuel },
    sessions: {
      notifyPlayers: opts.notifyPlayers ?? mockFn<NotifyPlayersFn>(),
    },
    bus: opts.bus ?? { emit: mockFn<BusEmitFn>() },
    config: opts.config,
    onCompensationRequeue: opts.onCompensationRequeue,
  };
}

const genericErrorArb = fc.constantFrom(
  'tx reverted',
  'gas estimation failed',
  'duel already resolved',
  'execution reverted',
  'insufficient funds for gas',
);

// ─── INV-Atomicity ─────────────────────────────────────────────────────
// Constitution §1.1 — on ANY failure, both players end at !inDuel.
// Mutation kills: L208/L212 BlockStatement on `if (!p1Cleared)` / `if (!p2Cleared)`.

describe('INV-Atomicity — both players end in pre-match state on any failure', () => {
  it('any error message → both players cleared from inDuel', async () => {
    await fc.assert(
      fc.asyncProperty(genericErrorArb, async (errorMsg) => {
        const queue = new MatchmakingQueue();
        const deps = makeDeps({
          matchmaking: queue,
          createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(new Error(errorMsg))),
        });

        await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
        await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
        await queue.tryMatch(TIER_1, COIN_FLIP);

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        expect(await queue.isInDuel(PLAYER1)).toBe(false);
        expect(await queue.isInDuel(PLAYER2)).toBe(false);
      }),
      { numRuns: 30 },
    );
  });

  it('non-Error throws (string, null, undefined, integer) → both players cleared', async () => {
    const nonErrorArb = fc.oneof(
      fc.string(),
      fc.constant(null),
      fc.constant(undefined),
      fc.integer(),
    );

    await fc.assert(
      fc.asyncProperty(nonErrorArb, async (thrown) => {
        const queue = new MatchmakingQueue();
        const deps = makeDeps({
          matchmaking: queue,
          createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(thrown)),
        });

        await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
        await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
        await queue.tryMatch(TIER_1, COIN_FLIP);

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        expect(await queue.isInDuel(PLAYER1)).toBe(false);
        expect(await queue.isInDuel(PLAYER2)).toBe(false);
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-Compensation ──────────────────────────────────────────────────
// Constitution §1.2 — every failure runs the full compensation pipeline.

describe('INV-Compensation — every failure executes the full compensation pipeline', () => {
  it('failure → notifyPlayers receives match:pending AND duel:cancelled exactly', async () => {
    await fc.assert(
      fc.asyncProperty(genericErrorArb, async (errorMsg) => {
        const notifyPlayers = vi.fn();
        const deps = makeDeps({
          createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(new Error(errorMsg))),
          notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
        });

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        const types = notifyPlayers.mock.calls.map(
          (c) => (c[1] as { type: string }).type,
        );
        expect(types.filter((t) => t === 'match:pending')).toHaveLength(1);
        expect(types.filter((t) => t === 'duel:cancelled')).toHaveLength(1);
      }),
      { numRuns: 25 },
    );
  });

  it('failure → addPlayer attempted EXACTLY ONCE for each player', async () => {
    await fc.assert(
      fc.asyncProperty(genericErrorArb, async (errorMsg) => {
        const queue = new MatchmakingQueue();
        const addSpy = vi.spyOn(queue, 'addPlayer');
        const deps = makeDeps({
          matchmaking: queue,
          createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(new Error(errorMsg))),
        });

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        // Strict count (anti-pattern #8): a buggy retry loop that called
        // addPlayer twice for one player would pass `toContain` but fails
        // strict count. Compensation must call each player exactly once.
        expect(addSpy).toHaveBeenCalledTimes(2);
        const addressesCalled = addSpy.mock.calls.map((c) => c[0]);
        expect(addressesCalled).toContain(PLAYER1);
        expect(addressesCalled).toContain(PLAYER2);
      }),
      { numRuns: 20 },
    );
  });
});

// ─── INV-NoCrash ───────────────────────────────────────────────────────
// Constitution §1.3 — saga NEVER propagates exceptions, even when ALL
// dependencies throw. The bot.ts caller never sees a rejection.
//
// REGRESSION P1.4 — earlier the `match:pending` SYNC notify was outside
// the try block. A throwing notify (closed sockets, OOM in JSON.stringify)
// crashed the saga before createDuel even ran. Fix: try/catch around the
// pre-await notify with `saga:notify:pending_failed` warn log.

describe('INV-NoCrash — saga always resolves, never rejects', () => {
  // numRuns deliberately low: each run triggers real linear backoff
  // (100ms + 200ms) inside clearDuelWithRetry × 2 players. The genericErrorArb
  // sample space is small, so 5 runs covers all branches.
  it(
    'createDuel + every compensation step throws → saga still resolves',
    { timeout: 30_000 },
    async () => {
      await fc.assert(
        fc.asyncProperty(genericErrorArb, async (errorMsg) => {
          // Reset call history per iteration so each generated errorMsg
          // independently witnesses the warn log assertion below. Without
          // this, iteration 1 populates the call history and iterations 2-N
          // pass for free even if the saga regressed for those errors.
          mockedLogger.warn.mockClear();

          const brokenQueue = {
            clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
            addPlayer: vi.fn().mockRejectedValue(new Error('Redis down')),
            isInDuel: vi.fn().mockResolvedValue(false),
            isInQueue: vi.fn().mockResolvedValue(false),
          } as unknown as IMatchmakingQueue;

          const brokenNotify = vi.fn().mockImplementation(() => {
            throw new Error('sessions broken');
          });
          const brokenBus = {
            emit: vi.fn().mockImplementation(() => {
              throw new Error('bus broken');
            }),
          };

          const deps = makeDeps({
            matchmaking: brokenQueue,
            createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(new Error(errorMsg))),
            notifyPlayers: mockFn<NotifyPlayersFn>(brokenNotify),
            bus: brokenBus,
          });

          await expect(
            createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps),
          ).resolves.toBeUndefined();

          // Pin the regression: a future `catch {}` that drops the warn log
          // must fail this assertion. Without it, the property "always
          // resolves" can be satisfied by silent swallow.
          expect(mockedLogger.warn).toHaveBeenCalledWith(
            'saga:notify:pending_failed',
            expect.objectContaining({
              player1: PLAYER1,
              player2: PLAYER2,
              error: expect.any(String),
            }),
          );
        }),
        { numRuns: 5 },
      );
    },
  );
});

// ─── INV-NotifyOrdering ────────────────────────────────────────────────
// Constitution §1.4 — match:pending precedes createDuel; duel:cancelled
// only emitted on the failure path, always AFTER match:pending in time.

describe('INV-NotifyOrdering — match:pending pre-createDuel, duel:cancelled only on failure', () => {
  it('SUCCESS path: match:pending fires, duel:cancelled does NOT', async () => {
    const notifyPlayers = vi.fn();
    // Use the typed sentinel so the mock honors the `Promise<0x{string}>`
    // contract of duelCreator.createDuel.
    const createDuel = vi
      .fn()
      .mockResolvedValue(
        '0x0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
      );
    const deps = makeDeps({
      createDuel: mockFn<CreateDuelFn>(createDuel),
      notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const types = notifyPlayers.mock.calls.map((c) => (c[1] as { type: string }).type);
    expect(types).toContain('match:pending');
    expect(types).not.toContain('duel:cancelled');

    // invocationCallOrder is a globally-monotonic counter across all mocks.
    const notifyOrder = notifyPlayers.mock.invocationCallOrder[0];
    const createOrder = createDuel.mock.invocationCallOrder[0];
    expect(notifyOrder).toBeLessThan(createOrder);
  });

  it('FAILURE path (any error): match:pending precedes duel:cancelled in time', async () => {
    await fc.assert(
      fc.asyncProperty(genericErrorArb, async (errorMsg) => {
        const notifyPlayers = vi.fn();
        const deps = makeDeps({
          createDuel: mockFn<CreateDuelFn>(vi.fn().mockRejectedValue(new Error(errorMsg))),
          notifyPlayers: mockFn<NotifyPlayersFn>(notifyPlayers),
        });

        await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

        const calls = notifyPlayers.mock.calls;
        const pendingIdx = calls.findIndex(
          (c) => (c[1] as { type: string }).type === 'match:pending',
        );
        const cancelledIdx = calls.findIndex(
          (c) => (c[1] as { type: string }).type === 'duel:cancelled',
        );

        expect(pendingIdx).toBeGreaterThanOrEqual(0);
        expect(cancelledIdx).toBeGreaterThanOrEqual(0);
        expect(pendingIdx).toBeLessThan(cancelledIdx);
      }),
      { numRuns: 20 },
    );
  });
});
