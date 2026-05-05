/**
 * Property-based invariant tests for `DuelReaper` — executable §1.4-§1.6
 * of `docs/DUELS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Properties covered (reaper-level):
 *   INV-PerDuelIsolation       — one duel error never aborts processing of others
 *   INV-OnChainAuthority       — readContract precedes any in-memory mutation
 *   INV-StaleAndBlockBoundary  — `>=` boundaries inclusive (timeout, blocks)
 */

import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, VAULT } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DuelReaper } from './duel-reaper.js';
import type { WorkerDuel } from './state.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ─── Constants ─────────────────────────────────────────────────────────

const TX_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
const INSTANT_TIMEOUT_MS = 30_000;
const SKILL_TIMEOUT_MS = 120_000;
const BLOCK_THRESHOLD = 100;

function defaultConfig() {
  return {
    reaperIntervalMs: 5_000,
    reaperInstantTimeoutMs: INSTANT_TIMEOUT_MS,
    reaperSkillTimeoutMs: SKILL_TIMEOUT_MS,
    reaperEmergencyTimeoutBlocks: BLOCK_THRESHOLD,
    vaultAddress: VAULT,
  };
}

function makeDuel(overrides: Partial<WorkerDuel> = {}): WorkerDuel {
  return {
    duelId: 1n,
    player1: PLAYER_A,
    player2: PLAYER_B,
    gameType: COIN_FLIP,
    tierId: 1,
    entryAmount: 1_000_000n,
    status: 'ACTIVE',
    seed: null,
    winner: null,
    createdAt: Date.now() - INSTANT_TIMEOUT_MS - 30_000, // past timeout
    resolvedAt: null,
    ...overrides,
  };
}

// ─── Bundle ────────────────────────────────────────────────────────────

interface ReaperMocks {
  readonly duelState: {
    getActiveDuels: ReturnType<typeof vi.fn>;
    resolveDuel: ReturnType<typeof vi.fn>;
    cancelDuel: ReturnType<typeof vi.fn>;
    getVrfRequestsForDuel: ReturnType<typeof vi.fn>;
    clearVrfRequest: ReturnType<typeof vi.fn>;
  };
  readonly creator: { emergencyCancel: ReturnType<typeof vi.fn> };
  readonly matchmaking: { clearDuel: ReturnType<typeof vi.fn> };
  readonly sessions: { notifyPlayer: ReturnType<typeof vi.fn> };
  readonly publicClient: {
    readContract: ReturnType<typeof vi.fn>;
    getBlockNumber: ReturnType<typeof vi.fn>;
    waitForTransactionReceipt: ReturnType<typeof vi.fn>;
  };
}

function makeMocks(): ReaperMocks {
  return {
    duelState: {
      getActiveDuels: vi.fn().mockReturnValue([]),
      resolveDuel: vi.fn(),
      cancelDuel: vi.fn(),
      getVrfRequestsForDuel: vi.fn().mockReturnValue([]),
      clearVrfRequest: vi.fn(),
    },
    creator: { emergencyCancel: vi.fn() },
    matchmaking: { clearDuel: vi.fn().mockResolvedValue(undefined) },
    sessions: { notifyPlayer: vi.fn().mockReturnValue(true) },
    publicClient: {
      readContract: vi.fn(),
      getBlockNumber: vi.fn().mockResolvedValue(1000n),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    },
  };
}

// withReaper: build a fresh reaper + mocks for each property iteration.
// Without this, mock state from a prior iteration's `mockResolvedValueOnce`
// queue could leak into the next. Anti-pattern #9 hardening.
type Ctor = ConstructorParameters<typeof DuelReaper>;
function buildReaper(configOverrides: Partial<ReturnType<typeof defaultConfig>> = {}): {
  reaper: DuelReaper;
  mocks: ReaperMocks;
} {
  const mocks = makeMocks();
  const reaper = new DuelReaper(
    mocks.duelState as unknown as Ctor[0],
    mocks.creator as unknown as Ctor[1],
    mocks.matchmaking as unknown as Ctor[2],
    mocks.sessions as unknown as Ctor[3],
    mocks.publicClient as unknown as Ctor[4],
    { ...defaultConfig(), ...configOverrides },
  );
  return { reaper, mocks };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── INV-PerDuelIsolation ──────────────────────────────────────────────
// Constitution §1.4 — a single duel's error never aborts processing of
// the rest. Each duel is processed inside its own try/catch within the for.

describe('INV-PerDuelIsolation — error in one duel does not abort others', () => {
  // Each outcome maps to a fully-controlled mock setup for that duel slot.
  //   'rpc_error'        → readContract rejects (read-side error)
  //   'mm_clear_throw'   → readContract → RESOLVED, but matchmaking.clearDuel
  //                        rejects (mutation-side error inside clearMatchmaking).
  //                        Constitution §1.4 isolation MUST cover throw sites
  //                        beyond just readContract — clearMatchmaking is the
  //                        most likely future regression site.
  //   'resolved'         → clean self-heal, mutation success
  //   'cancelled'        → clean self-heal, mutation success
  // The property: regardless of which slots fail (read OR mutation), ALL
  // slots are visited (readContract.calls === outcomes.length).
  type Outcome = 'rpc_error' | 'mm_clear_throw' | 'resolved' | 'cancelled';
  const outcomeArb: fc.Arbitrary<Outcome> = fc.constantFrom(
    'rpc_error',
    'mm_clear_throw',
    'resolved',
    'cancelled',
  );

  it('arbitrary mix of read+mutation outcomes (1..6) → readContract called for every duel', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(outcomeArb, { minLength: 1, maxLength: 6 }), async (outcomes) => {
        const { reaper, mocks } = buildReaper();
        const duels = outcomes.map((_, i) => makeDuel({ duelId: BigInt(i + 1) }));
        mocks.duelState.getActiveDuels.mockReturnValue(duels);

        // matchmaking.clearDuel uses Promise.allSettled inside clearMatchmaking
        // — rejections are logged, not propagated. To exercise the per-duel
        // isolation we need the rejection to happen inside the duel's try-
        // catch frame. Default to resolve; per-iteration override below.
        const clearStubs: Array<() => Promise<unknown>> = [];

        for (const o of outcomes) {
          if (o === 'rpc_error') {
            mocks.publicClient.readContract.mockRejectedValueOnce(new Error('rpc'));
            clearStubs.push(() => Promise.resolve());
          } else if (o === 'mm_clear_throw') {
            // Self-heal path: status RESOLVED → clearMatchmaking is invoked.
            // Inside clearMatchmaking, allSettled isolates rejections; the
            // outer per-duel try-catch must still treat the duel as handled
            // and continue to the next.
            mocks.publicClient.readContract.mockResolvedValueOnce(
              makeOnChainTuple(DuelStatus.RESOLVED),
            );
            clearStubs.push(() => Promise.reject(new Error('mm down')));
          } else if (o === 'resolved') {
            mocks.publicClient.readContract.mockResolvedValueOnce(
              makeOnChainTuple(DuelStatus.RESOLVED),
            );
            clearStubs.push(() => Promise.resolve());
          } else {
            mocks.publicClient.readContract.mockResolvedValueOnce(
              makeOnChainTuple(DuelStatus.CANCELLED),
            );
            clearStubs.push(() => Promise.resolve());
          }
        }

        // Wire clearDuel to drain the per-duel stub queue. Each clearMatchmaking
        // pumps two clearDuel calls (player1, player2); we cycle the same stub
        // for both to keep the index aligned with `duels[]`.
        let stubIdx = 0;
        let callsForCurrent = 0;
        mocks.matchmaking.clearDuel.mockImplementation(() => {
          const stub = clearStubs[stubIdx];
          callsForCurrent++;
          if (callsForCurrent >= 2) {
            stubIdx++;
            callsForCurrent = 0;
          }
          return stub ? stub() : Promise.resolve();
        });

        await reaper.tick();

        // Strict count (anti-pattern #8): a mutation that early-returned
        // on first error would leave readContract.calls < outcomes.length.
        // Equally important: a rejection from clearMatchmaking that escaped
        // the inner allSettled would propagate to the outer per-duel
        // try-catch but STILL allow the next duel's readContract.
        expect(mocks.publicClient.readContract).toHaveBeenCalledTimes(outcomes.length);

        // Resolved duels should be reflected in resolveDuel calls; cancelled
        // in cancelDuel. RPC errors and mm-clear-throw on RESOLVED both call
        // resolveDuel (the mutation happens BEFORE the throw). Counts ground-
        // truth the per-duel paths and prove non-error outcomes still complete.
        const resolvedCount = outcomes.filter(
          (o) => o === 'resolved' || o === 'mm_clear_throw',
        ).length;
        const cancelledCount = outcomes.filter((o) => o === 'cancelled').length;
        expect(mocks.duelState.resolveDuel).toHaveBeenCalledTimes(resolvedCount);
        expect(mocks.duelState.cancelDuel).toHaveBeenCalledTimes(cancelledCount);
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-OnChainAuthority ──────────────────────────────────────────────
// Constitution §1.5 — readContract MUST precede any in-memory mutation
// or operator tx side-effect. The on-chain state is the source of truth;
// in-memory is a mirror that follows.

describe('INV-OnChainAuthority — read precedes mutate; failed read → no mutation', () => {
  it('readContract throws → no resolveDuel / cancelDuel / emergencyCancel', async () => {
    const { reaper, mocks } = buildReaper();
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockRejectedValue(new Error('rpc timeout'));

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
  });

  it('readContract succeeds → invocation order is read < mutate', async () => {
    // For every status path that DOES mutate (RESOLVED, CANCELLED, ACTIVE+
    // emergency), the order must be: readContract first, mutation second.
    // A refactor that mutated optimistically and then verified would
    // break this order. invocationCallOrder is globally monotonic.
    const statusArb = fc.constantFrom<'resolved' | 'cancelled'>('resolved', 'cancelled');

    await fc.assert(
      fc.asyncProperty(statusArb, async (status) => {
        const { reaper, mocks } = buildReaper();
        mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
        const onChainStatus =
          status === 'resolved' ? DuelStatus.RESOLVED : DuelStatus.CANCELLED;
        mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(onChainStatus));

        await reaper.tick();

        const readOrder = mocks.publicClient.readContract.mock.invocationCallOrder[0];
        const mutationMock =
          status === 'resolved' ? mocks.duelState.resolveDuel : mocks.duelState.cancelDuel;
        const mutationOrder = mutationMock.mock.invocationCallOrder[0];

        expect(readOrder).toBeDefined();
        expect(mutationOrder).toBeDefined();
        // Strict less-than: read fully completes before mutation begins.
        expect(readOrder).toBeLessThan(mutationOrder as number);
      }),
      { numRuns: 15 },
    );
  });
});

// ─── INV-StaleAndBlockBoundary ─────────────────────────────────────────
// Constitution §1.6 — `>=` semantics. A duel exactly at the timeout
// boundary IS stale; exactly at the block threshold IS eligible for
// emergencyCancel. Mutation `>` would leave both edge cases stuck.

describe('INV-StaleAndBlockBoundary — `>=` boundaries are inclusive', () => {
  it('arbitrary age relative to timeout → stale iff age >= timeout', async () => {
    // delta ∈ [-5000, +5000] ms relative to timeout boundary.
    // For delta < 0, the duel is fresh and readContract MUST NOT be called.
    // For delta >= 0, the duel is stale and readContract IS called.
    const deltaArb = fc.integer({ min: -5_000, max: 5_000 });

    await fc.assert(
      fc.asyncProperty(deltaArb, async (delta) => {
        const { reaper, mocks } = buildReaper();
        const now = Date.now();
        // age = INSTANT_TIMEOUT_MS + delta. delta=0 means age==timeout.
        const createdAt = now - (INSTANT_TIMEOUT_MS + delta);
        const duel = makeDuel({ createdAt });

        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        mocks.publicClient.readContract.mockResolvedValue(
          makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
        );
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

        vi.setSystemTime(now);
        await reaper.tick();

        if (delta < 0) {
          // Not yet stale → no readContract.
          expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
        } else {
          // delta >= 0 (boundary inclusive) → readContract called.
          expect(mocks.publicClient.readContract).toHaveBeenCalled();
        }
      }),
      { numRuns: 30 },
    );
  });

  it('arbitrary blocks elapsed → emergencyCancel iff blocks >= threshold', async () => {
    // We hold the duel stale (past timeout) and vary blocksElapsed only.
    // Delta from threshold ∈ [-50, +50] blocks. Boundary inclusive (`>=`).
    const blockDeltaArb = fc.bigInt({ min: -50n, max: 50n });

    await fc.assert(
      fc.asyncProperty(blockDeltaArb, async (delta) => {
        const { reaper, mocks } = buildReaper();
        const duel = makeDuel({ createdAt: Date.now() - 60_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        const createdBlock = 1000n;
        const blocksElapsed = BigInt(BLOCK_THRESHOLD) + delta;
        mocks.publicClient.readContract.mockResolvedValue(
          makeOnChainTuple(DuelStatus.ACTIVE, createdBlock),
        );
        mocks.publicClient.getBlockNumber.mockResolvedValue(createdBlock + blocksElapsed);
        // Don't actually fire emergency tx — short-circuit with too_early.
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

        await reaper.tick();

        if (delta < 0n) {
          // Soft timeout: blocks not yet sufficient.
          expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
        } else {
          // Inclusive boundary: delta=0 means exactly at threshold,
          // emergencyCancel MUST fire.
          expect(mocks.creator.emergencyCancel).toHaveBeenCalledTimes(1);
        }
      }),
      { numRuns: 25 },
    );
  });
});
