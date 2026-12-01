/**
 * Property tests locking the settle-only rule for instant duels.
 *
 * The product invariant: a matched instant duel ALWAYS settles and is NEVER
 * refunded.  `emergencyCancel` (a refund) is gated to skill duels; a settle
 * step yielding 'wait' must return without cancelling/refunding/notifying;
 * the only refund an instant duel can reach is the permissionless `expireDuel`
 * past the on-chain `duelExpirationBlocks` deadline; and a confirmed
 * `executeFallback` must be reconciled as a RESOLUTION, never a cancellation.
 *
 * fast-check 4.7 with shrinking.  Mirrors the conventions of
 * `duel-reaper.property.test.ts` and `creator.property.test.ts`.
 */

import {
  type GameType,
  INSTANT_GAME_TYPES,
  SKILL_GAME_TYPES,
} from '@cryptoduels/shared/types/duel';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, VAULT } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { makeNonceQueue } from './creator-test-helpers.js';
import { DuelReaper } from './duel-reaper.js';
import type { WorkerDuel } from './state.js';

// ─── Constants ─────────────────────────────────────────────────────────

const INSTANT_TIMEOUT_MS = 30_000;
const SKILL_TIMEOUT_MS = 120_000;
const BLOCK_THRESHOLD = 100;
const EXPIRATION_BLOCKS = 300;
const _TX_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

function defaultConfig() {
  return {
    reaperIntervalMs: 5_000,
    reaperInstantTimeoutMs: INSTANT_TIMEOUT_MS,
    reaperSkillTimeoutMs: SKILL_TIMEOUT_MS,
    reaperEmergencyTimeoutBlocks: BLOCK_THRESHOLD,
    duelExpirationBlocks: EXPIRATION_BLOCKS,
    fallbackResolveAfterBlocks: 300,
    vaultAddress: VAULT,
  };
}

// ─── Builders ──────────────────────────────────────────────────────────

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
    createdAt: Date.now() - INSTANT_TIMEOUT_MS - 30_000, // stale by default
    resolvedAt: null,
    ...overrides,
  };
}

interface ReaperMocks {
  readonly duelState: {
    getActiveDuels: ReturnType<typeof vi.fn>;
    resolveDuel: ReturnType<typeof vi.fn>;
    cancelDuel: ReturnType<typeof vi.fn>;
    expireDuel: ReturnType<typeof vi.fn>;
    getVrfRequestsForDuel: ReturnType<typeof vi.fn>;
    clearVrfRequest: ReturnType<typeof vi.fn>;
  };
  readonly creator: {
    emergencyCancel: ReturnType<typeof vi.fn>;
    announceFallback: ReturnType<typeof vi.fn>;
    executeFallback: ReturnType<typeof vi.fn>;
  };
  readonly matchmaking: {
    clearDuel: ReturnType<typeof vi.fn>;
  };
  readonly sessions: {
    notifyPlayer: ReturnType<typeof vi.fn>;
  };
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
      expireDuel: vi.fn(),
      getVrfRequestsForDuel: vi.fn().mockReturnValue([]),
      clearVrfRequest: vi.fn(),
    },
    creator: {
      emergencyCancel: vi.fn(),
      announceFallback: vi.fn(),
      executeFallback: vi.fn(),
    },
    matchmaking: {
      clearDuel: vi.fn().mockResolvedValue(undefined),
    },
    sessions: {
      notifyPlayer: vi.fn().mockReturnValue(true),
    },
    publicClient: {
      readContract: vi.fn(),
      getBlockNumber: vi.fn().mockResolvedValue(1000n),
      getContractEvents: vi.fn().mockResolvedValue([]),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    },
  };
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

// ─── P1: instant gameType → emergencyCancel is NEVER called ───────────

describe('P1 — instant duels never reach emergencyCancel', () => {
  it('every instant gameType → emergencyCancel not called', async () => {
    const INSTANT_ARBS: fc.Arbitrary<GameType> = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, async (gameType) => {
        const { reaper, mocks } = buildReaper();
        const duel = makeDuel({ gameType: gameType as GameType });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        // On-chain: ACTIVE (instant game).
        mocks.publicClient.readContract.mockResolvedValue(
          makeOnChainTuple(1, 1000n, gameType as number),
        );
        mocks.publicClient.getBlockNumber.mockResolvedValue(1000n + BigInt(BLOCK_THRESHOLD));
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: _TX_HASH });

        await reaper.tick();

        expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      }),
      { numRuns: 8 },
    );
  });

  it('even with blocks >= emergency timeout → still no emergencyCancel', async () => {
    const INSTANT_ARBS: fc.Arbitrary<GameType> = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, async (gameType) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        mocks.publicClient.getBlockNumber.mockResolvedValue(
          createdBlock + BigInt(BLOCK_THRESHOLD) + 50n,
        );
        const duel = makeDuel({ gameType: gameType as GameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        // ACTIVE on-chain, blocks elapsed > emergency threshold.
        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType as number;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1); // ACTIVE
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';
        mocks.publicClient.readContract.mockResolvedValue(tuple);
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: _TX_HASH });

        await reaper.tick();

        expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      }),
      { numRuns: 5 },
    );
  });
});

// ─── P2: skill gameType → settle step never invoked ────────────────────

describe('P2 — skill duels never reach settleFallbackStep', () => {
  it('every skill gameType → announceFallback and executeFallback never called', async () => {
    const SKILL_ARBS: fc.Arbitrary<GameType> = fc.constantFrom(...SKILL_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(SKILL_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const duel = makeDuel({ gameType });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        // ACTIVE on-chain.
        mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(1, 1000n, gameType));
        mocks.publicClient.getBlockNumber.mockResolvedValue(1000n + BigInt(BLOCK_THRESHOLD));

        await reaper.tick();

        // settleFallbackStep should NOT have been called, which means:
        expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
        expect(mocks.creator.executeFallback).not.toHaveBeenCalled();
      }),
      { numRuns: 6 },
    );
  });

  it('skill gameType past emergency timeout → emergencyCancel (not settle)', async () => {
    const SKILL_ARBS: fc.Arbitrary<GameType> = fc.constantFrom(...SKILL_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(SKILL_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        mocks.publicClient.getBlockNumber.mockResolvedValue(
          createdBlock + BigInt(BLOCK_THRESHOLD) + 50n,
        );
        const duel = makeDuel({ gameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);
        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';
        mocks.publicClient.readContract.mockResolvedValue(tuple);
        mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: _TX_HASH });

        await reaper.tick();

        // Skill duels use emergencyCancel, NOT settleFallbackStep.
        expect(mocks.creator.emergencyCancel).toHaveBeenCalledTimes(1);
        expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
        expect(mocks.creator.executeFallback).not.toHaveBeenCalled();
      }),
      { numRuns: 5 },
    );
  });
});

// ─── P3: settle 'wait' → no state mutations ───────────────────────────

describe("P3 — settle 'wait' yields no side effects", () => {
  it('settle returns wait → no cancelDuel, no clearDuel, no notifyPlayer, no resolveDuel', async () => {
    const INSTANT_ARBS: fc.Arbitrary<GameType> = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const duel = makeDuel({ gameType });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        // Spy on settleInstantDuel — the reaper's actual entry point for instant duels.
        // Return 'wait' to simulate reveal pending / too early.
        const settlePath = await import('./duel-reaper-fallback.js');
        vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('wait');

        // Only duels + duelExpirationBlocks calls needed (reaper won't make extra reads
        // because settleInstantDuel returns 'wait' immediately).
        mocks.publicClient.readContract.mockReset();
        mocks.publicClient.readContract
          .mockResolvedValueOnce(makeOnChainTuple(1, 1000n, gameType as number)) // duels
          .mockResolvedValueOnce(EXPIRATION_BLOCKS); // duelExpirationBlocks

        mocks.publicClient.getContractEvents.mockResolvedValue([]);

        await reaper.tick();

        expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
        expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
        expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
        expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
      }),
      { numRuns: 5 },
    );
  });

  it('settle returns wait with no-vrf-hash → still no side effects', async () => {
    const { reaper, mocks } = buildReaper();
    const duel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    const settlePath = await import('./duel-reaper-fallback.js');
    vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('wait');

    mocks.publicClient.readContract.mockReset();
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(1, 1000n, COIN_FLIP)) // duels
      .mockResolvedValueOnce(EXPIRATION_BLOCKS); // duelExpirationBlocks

    mocks.publicClient.getContractEvents.mockResolvedValue([]);

    await reaper.tick();

    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
  });
});

// ─── P4: revealAt conditions drive announce/execute ───────────────────
// Since settleFallbackStep is called internally within settleInstantDuel,
// we test the dispatch by spying on settleFallbackStep within the settle
// chain, using a reaper-level test that verifies the settle path is reached.

describe('P4 — revealAt gating drives announceFallback vs executeFallback', () => {
  it('revealAt == 0 → announceFallback dispatched in settleFallbackStep', async () => {
    // Test settleFallbackStep directly: with revealAt=0 it calls announce.
    const settlePath = await import('./duel-reaper-fallback.js');

    const creator = {
      announceFallback: vi.fn().mockResolvedValue({ status: 'sent', txHash: _TX_HASH }),
      executeFallback: vi.fn(),
    };
    const publicClient = {
      readContract: vi.fn().mockResolvedValue(0n), // fallbackRevealAt = 0
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
      getBlockNumber: vi.fn().mockResolvedValue(1000n),
    };
    const deps: import('./duel-reaper-fallback.js').FallbackSettleDeps = {
      creator: creator as unknown as import('./creator.js').DuelCreator,
      publicClient: publicClient as unknown as import('viem').PublicClient,
      selfHealDeps: {
        duelState: {} as any,
        sessions: { notifyPlayer: vi.fn() } as any,
        matchmaking: { clearDuel: vi.fn() } as any,
        publicClient: publicClient as unknown as import('viem').PublicClient,
        vaultAddress: VAULT as `0x${string}`,
      },
      duelIdStr: '1',
      gameType: COIN_FLIP,
      createdAt: Date.now(),
    };

    const result = await settlePath.settleFallbackStep(deps);

    // revealAt=0 → announce path taken.
    expect(creator.announceFallback).toHaveBeenCalledTimes(1);
    expect(creator.executeFallback).not.toHaveBeenCalled();
    // announce sent → settle returns 'wait' (waiting for receipt).
    expect(result.kind).toBe('wait');
  });

  it('revealAt > 0, block > revealAt → executeFallback dispatched', async () => {
    const settlePath = await import('./duel-reaper-fallback.js');

    const creator = {
      announceFallback: vi.fn(),
      executeFallback: vi.fn().mockResolvedValue({ status: 'sent', txHash: _TX_HASH }),
    };
    const publicClient = {
      readContract: vi.fn().mockResolvedValue(1050n), // fallbackRevealAt = 1050
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
      getBlockNumber: vi.fn().mockResolvedValue(1051n), // block > revealAt
    };
    const deps: import('./duel-reaper-fallback.js').FallbackSettleDeps = {
      creator: creator as unknown as import('./creator.js').DuelCreator,
      publicClient: publicClient as unknown as import('viem').PublicClient,
      selfHealDeps: {
        duelState: {} as any,
        sessions: { notifyPlayer: vi.fn() } as any,
        matchmaking: { clearDuel: vi.fn() } as any,
        publicClient: publicClient as unknown as import('viem').PublicClient,
        vaultAddress: VAULT as `0x${string}`,
      },
      duelIdStr: '1',
      gameType: COIN_FLIP,
      createdAt: Date.now(),
    };

    const result = await settlePath.settleFallbackStep(deps);

    // block > revealAt → execute path taken.
    expect(creator.executeFallback).toHaveBeenCalledTimes(1);
    expect(creator.announceFallback).not.toHaveBeenCalled();
    // execute sent + success → settle returns 'resolve'.
    expect(result.kind).toBe('resolve');
  });
});

// ─── P5: confirmed executeFallback → resolution reconciliation ────────

describe('P5 — confirmed executeFallback reconciles as RESOLUTION', () => {
  it('executeFallback confirmed → resolveDuel called, NOT cancelDuel', async () => {
    const { reaper, mocks } = buildReaper();
    const duel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    // Spy on settleInstantDuel — the reaper's actual entry point for instant duels.
    // Return 'resolve' to simulate confirmed executeFallback.
    const settlePath = await import('./duel-reaper-fallback.js');
    vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('resolve');

    // Self-heal resolved path expects:
    //   readContract(duels) → RESOLVED (2) so selfHealResolvedDuel enters
    //   the RESOLVED branch, then getContractEvents → a DuelResolved event.
    mocks.publicClient.readContract.mockReset();
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(2, 1000n, COIN_FLIP)) // duels → RESOLVED
      .mockResolvedValueOnce(EXPIRATION_BLOCKS); // duelExpirationBlocks

    // selfHealResolvedDuel needs the winner/seed from the event.
    mocks.publicClient.getContractEvents.mockResolvedValue([
      {
        args: { winner: PLAYER_A, seed: 42n },
      } as unknown as import('viem').Log,
    ]);

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  it('executeFallback confirmed → clearDuel on matchmaking too', async () => {
    const { reaper, mocks } = buildReaper();
    const duel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    const settlePath = await import('./duel-reaper-fallback.js');
    vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('resolve');

    mocks.publicClient.readContract.mockReset();
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(2, 1000n, COIN_FLIP)) // duels → RESOLVED
      .mockResolvedValueOnce(EXPIRATION_BLOCKS); // duelExpirationBlocks

    mocks.publicClient.getContractEvents.mockResolvedValue([
      {
        args: { winner: PLAYER_A, seed: 42n },
      } as unknown as import('viem').Log,
    ]);

    await reaper.tick();

    // selfHealResolvedDuel → resolveDuel + clearDuel(player1) + clearDuel(player2).
    expect(mocks.duelState.resolveDuel).toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledTimes(2);
  });

  it('executeFallback reverted (wait) → no resolveDuel, no cancelDuel', async () => {
    const { reaper, mocks } = buildReaper();
    const duel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    const settlePath = await import('./duel-reaper-fallback.js');
    vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('wait');

    mocks.publicClient.readContract.mockReset();
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(1, 1000n, COIN_FLIP)) // duels
      .mockResolvedValueOnce(EXPIRATION_BLOCKS); // duelExpirationBlocks

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });
});

// ─── Combined: randomised sweep across all inputs ─────────────────────

describe('Combined sweep — P1: instant duels never call emergencyCancel', () => {
  it('arbitrary instant gameType + revealAt → emergencyCancel never called', async () => {
    const INSTANT_ARBS = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, fc.nat(1000), async (gameType: GameType, revealAt) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        const duel = makeDuel({ gameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType as number;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';

        const settlePath = await import('./duel-reaper-fallback.js');
        vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue(
          revealAt === 0 ? 'wait' : 'resolve',
        );

        if (revealAt > 0) {
          const resolvedTuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
          resolvedTuple[DUEL_FIELD.STATUS] = BigInt(2);
          resolvedTuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
          resolvedTuple[DUEL_FIELD.VRF_REQUEST_HASH] =
            '0x0000000000000000000000000000000000000000000000000000000000000000';
          mocks.publicClient.readContract.mockReset();
          mocks.publicClient.readContract
            .mockResolvedValueOnce(tuple)
            .mockResolvedValueOnce(resolvedTuple);
          mocks.publicClient.getContractEvents.mockResolvedValue([
            {
              args: { winner: PLAYER_A, seed: 42n },
            } as unknown as import('viem').Log,
          ]);
        } else {
          mocks.publicClient.readContract.mockResolvedValue(tuple);
          mocks.publicClient.getContractEvents.mockResolvedValue([]);
        }

        await reaper.tick();

        expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      }),
      { numRuns: 8 },
    );
  });
});

describe('Combined sweep — P2: skill duels never call fallback methods', () => {
  it('arbitrary skill gameType → no announceFallback or executeFallback', async () => {
    const SKILL_ARBS = fc.constantFrom(...SKILL_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(SKILL_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        const duel = makeDuel({ gameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';

        mocks.publicClient.readContract.mockResolvedValue(tuple);
        mocks.publicClient.getContractEvents.mockResolvedValue([]);

        await reaper.tick();

        expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
        expect(mocks.creator.executeFallback).not.toHaveBeenCalled();
      }),
      { numRuns: 6 },
    );
  });
});

describe('Combined sweep — P3: settle wait yields no mutations', () => {
  it('instant gameType + revealAt=0 → no cancelDuel, clearDuel, notifyPlayer', async () => {
    const INSTANT_ARBS = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        const duel = makeDuel({ gameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType as number;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';

        const settlePath = await import('./duel-reaper-fallback.js');
        vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('wait');
        mocks.publicClient.readContract.mockResolvedValue(tuple);
        mocks.publicClient.getContractEvents.mockResolvedValue([]);

        await reaper.tick();

        expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
        expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
        expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
      }),
      { numRuns: 5 },
    );
  });
});

describe('Combined sweep — P5: settle resolve reconciles as resolution', () => {
  it('instant gameType + revealAt>0 → resolveDuel called, cancelDuel not called', async () => {
    const INSTANT_ARBS = fc.constantFrom(...INSTANT_GAME_TYPES);
    await fc.assert(
      fc.asyncProperty(INSTANT_ARBS, async (gameType: GameType) => {
        const { reaper, mocks } = buildReaper();
        const createdBlock = 1000n;
        const duel = makeDuel({ gameType, createdAt: Date.now() - 200_000 });
        mocks.duelState.getActiveDuels.mockReturnValue([duel]);

        const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
        tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
        tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
        tuple[DUEL_FIELD.GAME_TYPE] = gameType as number;
        tuple[DUEL_FIELD.TIER] = 1;
        tuple[DUEL_FIELD.STATUS] = BigInt(1);
        tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';

        const settlePath = await import('./duel-reaper-fallback.js');
        vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('resolve');

        const resolvedTuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
        resolvedTuple[DUEL_FIELD.STATUS] = BigInt(2);
        resolvedTuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
        resolvedTuple[DUEL_FIELD.VRF_REQUEST_HASH] =
          '0x0000000000000000000000000000000000000000000000000000000000000000';
        mocks.publicClient.readContract.mockReset();
        mocks.publicClient.readContract
          .mockResolvedValueOnce(tuple)
          .mockResolvedValueOnce(resolvedTuple);
        mocks.publicClient.getContractEvents.mockResolvedValue([
          {
            args: { winner: PLAYER_A, seed: 42n },
          } as unknown as import('viem').Log,
        ]);

        await reaper.tick();

        expect(mocks.duelState.resolveDuel).toHaveBeenCalled();
        expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
      }),
      { numRuns: 6 },
    );
  });
});
