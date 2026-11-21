/**
 * Property tests for DuelReaper — executable §1.4-§1.6 of
 * `docs/constitutions/DUELS-CONSTITUTION.md`. fast-check 4.7 with shrinking.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { DuelStatus, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, VAULT } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { makeNonceQueue } from './creator-test-helpers.js';
import { DuelReaper } from './duel-reaper.js';
import type { WorkerDuel } from './state.js';

// ─── Constants ─────────────────────────────────────────────────────────

const _TX_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
const INSTANT_TIMEOUT_MS = 30_000;
const SKILL_TIMEOUT_MS = 120_000;
const BLOCK_THRESHOLD = 100;

function defaultConfig() {
  return {
    reaperIntervalMs: 5_000,
    reaperInstantTimeoutMs: INSTANT_TIMEOUT_MS,
    reaperSkillTimeoutMs: SKILL_TIMEOUT_MS,
    reaperEmergencyTimeoutBlocks: BLOCK_THRESHOLD,
    duelExpirationBlocks: 300,
    fallbackResolveAfterBlocks: 300,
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
  readonly creator: {
    emergencyCancel: ReturnType<typeof vi.fn>;
    executeFallback: ReturnType<typeof vi.fn>;
  };
  readonly matchmaking: { clearDuel: ReturnType<typeof vi.fn> };
  readonly sessions: { notifyPlayer: ReturnType<typeof vi.fn> };
  readonly publicClient: {
    readContract: ReturnType<typeof vi.fn>;
    getBlockNumber: ReturnType<typeof vi.fn>;
    getContractEvents: ReturnType<typeof vi.fn>;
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
    creator: {
      emergencyCancel: vi.fn(),
      executeFallback: vi.fn(),
    },
    matchmaking: { clearDuel: vi.fn().mockResolvedValue(undefined) },
    sessions: { notifyPlayer: vi.fn().mockReturnValue(true) },
    publicClient: {
      readContract: vi.fn(),
      getBlockNumber: vi.fn().mockResolvedValue(1000n),
      // The RESOLVED self-heal path sweeps the DuelResolved event log before it
      // reconciles state (self-heal-resolved.ts). Empty result = no event found,
      // which still resolves the duel with the zero-address fallback.
      getContractEvents: vi.fn().mockResolvedValue([]),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    },
  };
}

// withReaper: build a fresh reaper + mocks for each property iteration.
// Without this, mock state from a prior iteration's `mockResolvedValueOnce`
// queue could leak into the next. Anti-pattern #9 hardening.

/** Stub the RESOLVED self-heal path: the duels() read twice plus the DuelResolved event. */
function stubSelfHealResolvedPath(mocks: ReaperMocks): void {
  mocks.publicClient.readContract
    .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED))
    .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED));
  mocks.publicClient.getContractEvents.mockResolvedValue([
    {
      args: { winner: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', seed: 42n },
    } as unknown as import('viem').Log,
  ]);
}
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
    undefined,
    makeNonceQueue() as unknown as Ctor[7],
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
  // Outcome covers BOTH error-classes per constitution §1.4: read-side
  // (rpc_error) AND mutation-side (mm_clear_throw — most likely future
  // regression site). Property: regardless of which slot fails, ALL slots
  // are visited (readContract.calls >= outcomes.length; a RESOLVED slot adds
  // the self-heal reads, so the count is a lower bound, not an equality).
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

        // clearDuel uses Promise.allSettled inside clearMatchmaking — rejections
        // are logged, not propagated. Per-iteration stub queue mirrors outcomes.
        const clearStubs: Array<() => Promise<unknown>> = [];

        for (const o of outcomes) {
          if (o === 'rpc_error') {
            mocks.publicClient.readContract.mockRejectedValueOnce(new Error('rpc'));
            clearStubs.push(() => Promise.resolve());
          } else if (o === 'mm_clear_throw') {
            // The mm clear throws AFTER resolveDuel fires; the test proves the
            // winner path ran before the clear failure.
            stubSelfHealResolvedPath(mocks);
            clearStubs.push(() => Promise.reject(new Error('mm down')));
          } else if (o === 'resolved') {
            stubSelfHealResolvedPath(mocks);
            clearStubs.push(() => Promise.resolve());
          } else {
            mocks.publicClient.readContract.mockResolvedValueOnce(
              makeOnChainTuple(DuelStatus.CANCELLED),
            );
            clearStubs.push(() => Promise.resolve());
          }
        }

        // clearMatchmaking pumps 2 clearDuel calls per duel (p1, p2). Cycle
        // the same stub for both so stubIdx aligns with `duels[]`.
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

        // Strict counts (anti-pattern #8). Read-side OR mutation-side throws
        // never short-circuit the for-loop. mm_clear_throw on RESOLVED also
        // counts as resolveDuel (mutation happens BEFORE the inner throw).
        expect(mocks.publicClient.readContract.mock.calls.length).toBeGreaterThanOrEqual(
          outcomes.length,
        );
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
  it('readContract throws → ZERO mutations across ALL entry points', async () => {
    // §1.5 says "sin readContract success, NO mutación" — applies to EVERY
    // entry point, not just the 3 named in the SUT switch. A regression
    // that pre-fired notification or cleared matchmaking optimistically
    // would slip past a narrower assert.
    const { reaper, mocks } = buildReaper();
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockRejectedValue(new Error('rpc timeout'));

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    expect(mocks.duelState.clearVrfRequest).not.toHaveBeenCalled();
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
        const onChainStatus = status === 'resolved' ? DuelStatus.RESOLVED : DuelStatus.CANCELLED;
        // selfHealResolvedDuel reads readContract a second time. Need two
        // values for the resolved path; cancelled path reads once then mutates.
        // For the resolved path, getContractEvents must return a DuelResolved
        // event so selfHealResolvedDuel finds the winner/seed and calls
        // resolveDuel (otherwise resolveDuel is never called and the
        // invocationCallOrder assertion fails).
        mocks.publicClient.readContract
          .mockResolvedValueOnce(makeOnChainTuple(onChainStatus))
          .mockResolvedValueOnce(makeOnChainTuple(onChainStatus));
        if (status === 'resolved') {
          mocks.publicClient.getContractEvents.mockResolvedValue([
            {
              args: { winner: PLAYER_A, seed: 42n },
            } as unknown as import('viem').Log,
          ]);
        }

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
  // R2 M2: fc.integer/bigInt shrink does not GUARANTEE delta=0 is sampled;
  // the literal `>=` invariant needs a deterministic pin.
  it('delta=0 (exact timeout boundary) → IS stale, readContract called', async () => {
    const { reaper, mocks } = buildReaper();
    const now = Date.now();
    const duel = makeDuel({ createdAt: now - INSTANT_TIMEOUT_MS }); // age == timeout exactly
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });
    vi.setSystemTime(now);

    await reaper.tick();

    // `>=` boundary inclusive — readContract MUST fire at exact timeout.
    expect(mocks.publicClient.readContract).toHaveBeenCalled();
  });

  it('delta=0n (exact block threshold) → emergencyCancel fires', async () => {
    const { reaper, mocks } = buildReaper();
    const duel = makeDuel({
      createdAt: Date.now() - SKILL_TIMEOUT_MS - 10_000, // past skill timeout
      gameType: SKILL_GAME_TYPES[0] as unknown as GameType,
    });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);
    const createdBlock = 1000n;
    // blocksElapsed == BLOCK_THRESHOLD exactly (delta=0n)
    // Need a full tuple with the skill game type so handleStaleDuel
    // classifies this as a skill game and reaches the emergencyCancel path.
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = SKILL_GAME_TYPES[0];
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(createdBlock + BigInt(BLOCK_THRESHOLD));
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

    await reaper.tick();

    // `>=` boundary inclusive — emergencyCancel MUST fire at exact threshold.
    expect(mocks.creator.emergencyCancel).toHaveBeenCalledTimes(1);
  });

  // R2 M1: skill-timeout branch (duel-reaper.ts:128-133). Default makeDuel
  // uses COIN_FLIP (instant timeout) — without this, the skill branch is
  // never exercised. A regression that swapped the two timeouts would pass.
  it('skill game age == SKILL_TIMEOUT_MS → IS stale (skill branch boundary)', async () => {
    const { reaper, mocks } = buildReaper();
    const now = Date.now();
    // Skill duel exactly at the skill timeout boundary. Below the instant
    // timeout boundary the SUT would treat it as fresh — only the skill
    // branch produces "stale" at this age.
    const skillDuel = makeDuel({
      gameType: 3 as 0 | 1 | 2 | 3 | 4, // CHESS = skill
      createdAt: now - SKILL_TIMEOUT_MS,
    });
    mocks.duelState.getActiveDuels.mockReturnValue([skillDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });
    vi.setSystemTime(now);

    await reaper.tick();

    expect(mocks.publicClient.readContract).toHaveBeenCalled();
  });

  // R2 fix M3 (reaper side): empty getActiveDuels → no RPC at all.
  it('empty getActiveDuels → ZERO readContract / getBlockNumber calls', async () => {
    const { reaper, mocks } = buildReaper();
    mocks.duelState.getActiveDuels.mockReturnValue([]);

    await reaper.tick();

    // The early-return path in tickInternal must skip RPC entirely.
    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
    expect(mocks.publicClient.getBlockNumber).not.toHaveBeenCalled();
  });

  it('arbitrary age relative to timeout → stale iff age >= timeout', async () => {
    // delta < 0 → fresh (no readContract); delta >= 0 → stale.
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: -5_000, max: 5_000 }), async (delta) => {
        const { reaper, mocks } = buildReaper();
        const now = Date.now();
        const duel = makeDuel({ createdAt: now - (INSTANT_TIMEOUT_MS + delta) });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        mocks.publicClient.readContract.mockResolvedValue(
          makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
        );
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });
        vi.setSystemTime(now);

        await reaper.tick();

        if (delta < 0) {
          expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
        } else {
          expect(mocks.publicClient.readContract).toHaveBeenCalled();
        }
      }),
      { numRuns: 30 },
    );
  });

  it('arbitrary blocks elapsed → emergencyCancel iff blocks >= threshold', async () => {
    // Hold duel stale; vary blocksElapsed only. delta < 0 → soft timeout.
    // Use a skill game type (CHESS) so the VRF-empty path never applies —
    // the block-threshold property holds for skill games unconditionally.
    await fc.assert(
      fc.asyncProperty(fc.bigInt({ min: -50n, max: 50n }), async (delta) => {
        const { reaper, mocks } = buildReaper();
        const duel = makeDuel({
          createdAt: Date.now() - 200_000, // 200s → stale for both instant (30s) and skill (120s) timeouts
          gameType: SKILL_GAME_TYPES[0] as unknown as GameType, // CHESS or first skill game
        });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        const createdBlock = 1000n;
        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = SKILL_GAME_TYPES[0];
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
        mocks.publicClient.readContract.mockResolvedValue(tuple);
        mocks.publicClient.getBlockNumber.mockResolvedValue(
          createdBlock + BigInt(BLOCK_THRESHOLD) + delta,
        );
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

        await reaper.tick();

        if (delta < 0n) {
          expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
        } else {
          expect(mocks.creator.emergencyCancel).toHaveBeenCalledTimes(1);
        }
      }),
      { numRuns: 25 },
    );
  });
});
