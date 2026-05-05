/**
 * Property-based invariant tests for `reconcileDuelState` — executable §1.7
 * of `docs/DUELS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Property covered (reconcile-level):
 *   INV-StartupReconciliation — for arbitrary mix of on-chain statuses,
 *     each duel maps deterministically to its action AND RPC error in
 *     one slot does not affect reconciliation of any other slot.
 */

import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { zeroAddress } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
  VAULT,
} from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import type { DuelStateManager, WorkerDuel } from './state.js';
import { WorkerDuelStatus } from './state.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Dynamic import: vi.mock hoisting requires this for './reconcile.js' to
// see the mocked logger. Same pattern as `reconcile.test.ts`.
const { reconcileDuelState } = await import('./reconcile.js');

// ─── Constants ─────────────────────────────────────────────────────────

const config = { vaultAddress: VAULT } as unknown as import('../config.js').Config;

// ─── Bundle ────────────────────────────────────────────────────────────

interface ReconcileMocks {
  readonly duelState: {
    getActiveDuels: ReturnType<typeof vi.fn>;
    resolveDuel: ReturnType<typeof vi.fn>;
    cancelDuel: ReturnType<typeof vi.fn>;
  };
  readonly matchmaking: { clearDuel: ReturnType<typeof vi.fn> };
  readonly publicClient: { readContract: ReturnType<typeof vi.fn> };
}

function makeMocks(): ReconcileMocks {
  return {
    duelState: {
      getActiveDuels: vi.fn<() => WorkerDuel[]>().mockReturnValue([]),
      resolveDuel: vi.fn(),
      cancelDuel: vi.fn(),
    },
    matchmaking: { clearDuel: vi.fn().mockResolvedValue(undefined) },
    publicClient: { readContract: vi.fn() },
  };
}

function makeWorkerDuel(overrides: Partial<WorkerDuel> = {}): WorkerDuel {
  return {
    duelId: 1n,
    player1: PLAYER_A,
    player2: PLAYER_B,
    gameType: COIN_FLIP,
    tierId: TIER_1,
    entryAmount: 1_000_000n,
    status: WorkerDuelStatus.ACTIVE,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── INV-StartupReconciliation ─────────────────────────────────────────
// Constitution §1.7 — for each in-memory ACTIVE duel, the on-chain status
// determines the action: ACTIVE→no-op, RESOLVED→resolveDuel + clearDuel×2,
// CANCELLED→cancelDuel + clearDuel×2, PENDING/unknown→error log + skip.
// RPC error in one slot is isolated and does not affect other slots.

type ChainOutcome = 'active' | 'resolved' | 'cancelled' | 'pending' | 'unknown' | 'rpc_error';
const outcomeArb: fc.Arbitrary<ChainOutcome> = fc.constantFrom(
  'active',
  'resolved',
  'cancelled',
  'pending',
  'unknown',
  'rpc_error',
);

describe('INV-StartupReconciliation — deterministic action per status, RPC errors isolated', () => {
  // R2 fix M3 (reconcile side): empty getActiveDuels → no RPC at all.
  it('empty getActiveDuels → ZERO readContract / clearDuel / mutation calls', async () => {
    const mocks = makeMocks();
    mocks.duelState.getActiveDuels.mockReturnValue([]);

    await reconcileDuelState(
      mocks.duelState as unknown as DuelStateManager,
      mocks.matchmaking as unknown as IMatchmakingQueue,
      mocks.publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
      config,
    );

    // The early-return path (reconcile.ts:46-49) must skip everything.
    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
  });

  it('arbitrary mix of on-chain statuses (1..6 duels) → exact action counts', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(outcomeArb, { minLength: 1, maxLength: 6 }), async (outcomes) => {
        const mocks = makeMocks();
        const duels = outcomes.map((_, i) => makeWorkerDuel({ duelId: BigInt(i + 1) }));
        mocks.duelState.getActiveDuels.mockReturnValue(duels);

        for (const o of outcomes) {
          switch (o) {
            case 'rpc_error':
              mocks.publicClient.readContract.mockRejectedValueOnce(new Error('rpc'));
              break;
            case 'unknown':
              // Status 99 is not in the DuelStatus enum.
              mocks.publicClient.readContract.mockResolvedValueOnce(makeOnChainTuple(99));
              break;
            case 'pending':
              mocks.publicClient.readContract.mockResolvedValueOnce(
                makeOnChainTuple(DuelStatus.PENDING),
              );
              break;
            case 'active':
              mocks.publicClient.readContract.mockResolvedValueOnce(
                makeOnChainTuple(DuelStatus.ACTIVE),
              );
              break;
            case 'resolved':
              mocks.publicClient.readContract.mockResolvedValueOnce(
                makeOnChainTuple(DuelStatus.RESOLVED),
              );
              break;
            case 'cancelled':
              mocks.publicClient.readContract.mockResolvedValueOnce(
                makeOnChainTuple(DuelStatus.CANCELLED),
              );
              break;
          }
        }

        await reconcileDuelState(
          mocks.duelState as unknown as DuelStateManager,
          mocks.matchmaking as unknown as IMatchmakingQueue,
          mocks.publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
          config,
        );

        // Ground truth: only resolved/cancelled mutate state. ACTIVE is
        // a no-op, PENDING/unknown log+skip, rpc_error throws+isolated.
        const expectedResolves = outcomes.filter((o) => o === 'resolved').length;
        const expectedCancels = outcomes.filter((o) => o === 'cancelled').length;
        const mutating = expectedResolves + expectedCancels;

        // Strict counts (anti-pattern #8): the only paths that mutate
        // state are RESOLVED and CANCELLED. A regression to mutate on
        // ACTIVE/PENDING/unknown would break these exact equalities.
        expect(mocks.duelState.resolveDuel).toHaveBeenCalledTimes(expectedResolves);
        expect(mocks.duelState.cancelDuel).toHaveBeenCalledTimes(expectedCancels);

        // clearDuel×2 per mutation. RPC errors and ACTIVE/PENDING/unknown
        // don't trigger clearDuel — only the two mutating paths do.
        expect(mocks.matchmaking.clearDuel).toHaveBeenCalledTimes(mutating * 2);

        // readContract is called once per duel REGARDLESS of outcome
        // (the for-loop continues past errors). Strict equality pin.
        expect(mocks.publicClient.readContract).toHaveBeenCalledTimes(outcomes.length);
      }),
      { numRuns: 25 },
    );
  });

  it('rpc_error in arbitrary slot → other slots reconcile normally', async () => {
    // Specific slice of the property: pick a slot to inject error and
    // assert the other slots still mutate. Pinned because the property
    // above counts mutations globally — this verifies isolation per-slot.
    const positionArb = fc.integer({ min: 0, max: 4 });

    await fc.assert(
      fc.asyncProperty(positionArb, async (errorPos) => {
        const mocks = makeMocks();
        const N = 5;
        const duels = Array.from({ length: N }, (_, i) =>
          makeWorkerDuel({ duelId: BigInt(i + 1) }),
        );
        mocks.duelState.getActiveDuels.mockReturnValue(duels);

        for (let i = 0; i < N; i++) {
          if (i === errorPos) {
            mocks.publicClient.readContract.mockRejectedValueOnce(new Error('rpc'));
          } else {
            // Every non-error slot is RESOLVED — easy to count.
            mocks.publicClient.readContract.mockResolvedValueOnce(
              makeOnChainTuple(DuelStatus.RESOLVED),
            );
          }
        }

        await reconcileDuelState(
          mocks.duelState as unknown as DuelStateManager,
          mocks.matchmaking as unknown as IMatchmakingQueue,
          mocks.publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
          config,
        );

        // The error slot does NOT call resolveDuel; the rest (N-1) do.
        expect(mocks.duelState.resolveDuel).toHaveBeenCalledTimes(N - 1);
        expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();

        // The non-error duels invoke resolveDuel with the correct duelId.
        // A regression where the error aborted the for-loop would leave
        // some duels unprocessed and break this count.
        for (let i = 0; i < N; i++) {
          if (i === errorPos) continue;
          expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith(
            String(i + 1),
            zeroAddress,
            0n,
          );
        }
      }),
      { numRuns: 15 },
    );
  });
});
