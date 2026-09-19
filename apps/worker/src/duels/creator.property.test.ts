/**
 * Property-based invariant tests for `DuelCreator` — executable §1.1-§1.3
 * of `docs/constitutions/DUELS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Properties covered (creator-level):
 *   INV-NonceQueueSerialization     — every on-chain tx method enqueues ≥1 before write
 *   INV-VrfFeeBoundary              — skill→value=0n exact, VRF→value>0n
 *   INV-EmergencyCancelDiscriminated — known reverts → typed result; permanent NO retry
 */

import { GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import type { PublicClient, WalletClient } from 'viem';
import { parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: { operatorTx: vi.fn() },
}));

import { DuelCreator } from './creator.js';

// ─── Constants ─────────────────────────────────────────────────────────

const PLAYER1 = '0x1111111111111111111111111111111111111111' as const;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as const;
const TX_HASH = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as const;
const VAULT_ADDRESS = '0x3333333333333333333333333333333333333333' as const;
const VRF_ADDRESS = '0x4444444444444444444444444444444444444444' as const;
const REPLAY_HASH = `0x${'cc'.repeat(32)}` as `0x${string}`;
const OPERATOR_ACCOUNT = { address: `0x${'aa'.repeat(20)}` } as const;
const DUEL_ID = 42n;

// Source-of-truth set imported from shared. GameType ∈ {0..4}: CoinFlip,
// Dice, HigherLower (VRF) + Chess, Pong (skill). The arbitrary below
// enumerates ALL five so a future regression that excluded PONG from
// `isSkillGame` (or added a new GameType to shared but not the reaper's
// SKILL_TYPES_SET) gets flagged here.
const ALL_GAME_TYPES = [
  GameType.COIN_FLIP,
  GameType.DICE,
  GameType.HIGHER_LOWER,
  GameType.CHESS,
  GameType.PONG,
] as const;
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);
function isSkill(gameType: GameType): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

// ─── Bundle ────────────────────────────────────────────────────────────

interface Bundle {
  readonly creator: DuelCreator;
  readonly enqueue: ReturnType<typeof vi.fn>;
  readonly writeContract: ReturnType<typeof vi.fn>;
  readonly simulateContract: ReturnType<typeof vi.fn>;
  readonly publicClient: PublicClient;
}

interface BuildOpts {
  readonly simulateImpl?: ReturnType<typeof vi.fn>;
  readonly readContractImpl?: ReturnType<typeof vi.fn>;
}

// withCreator: each property iteration spins a fresh creator + mocks.
// Without isolation the `mockRejectedValue` queue from one iteration would
// leak into the next, breaking the property assumption that each input is
// independent. Anti-pattern #9 hardening.
function buildBundle(opts: BuildOpts = {}): Bundle {
  const enqueue = vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42));
  const writeContract = vi.fn().mockResolvedValue(TX_HASH);
  const simulateContract =
    opts.simulateImpl ?? vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } });
  const readContract = opts.readContractImpl ?? vi.fn().mockResolvedValue(100_000_000_000_000n);

  const publicClient = {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract,
    simulateContract,
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success', blockNumber: 100n }),
  } as unknown as PublicClient;

  const walletClient = {
    account: OPERATOR_ACCOUNT,
    writeContract,
  } as unknown as WalletClient;

  const cfg = {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: '',
    chainId: 2020,
    roninRpcUrl: 'https://rpc.example.com',
  } as unknown as Config;

  const creator = new DuelCreator(
    walletClient,
    publicClient,
    { enqueue } as unknown as NonceQueue,
    cfg,
  );
  return { creator, enqueue, writeContract, simulateContract, publicClient };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── INV-NonceQueueSerialization ──────────────────────────────────────
// Constitution §1.1 — operator wallet single-source-of-truth for nonce.
// Every on-chain tx method MUST flow through nonceQueue.enqueue, otherwise
// concurrent writes collide on the same nonce → revert cascade.

describe('INV-NonceQueueSerialization — every public tx method enqueues before writing', () => {
  // R1 fix H2: include emergencyCancel (the most security-critical operator
  // method — moves escrow). The constitution §1.1 explicitly enumerates it,
  // so the property must too. We use the success path (default mocks) so
  // emergencyCancel returns { status: 'sent' } and writeContract is called.
  type Method =
    | 'createDuel'
    | 'resolveSkillDuel'
    | 'resolveSkillDuelDraw'
    | 'cancelDuel'
    | 'emergencyCancel';
  const methodArb: fc.Arbitrary<Method> = fc.constantFrom(
    'createDuel',
    'resolveSkillDuel',
    'resolveSkillDuelDraw',
    'cancelDuel',
    'emergencyCancel',
  );
  // R1 fix H1: enumerate ALL 5 game types (was 0..3, missing PONG=4).
  const gameTypeArb = fc.constantFrom(...ALL_GAME_TYPES);

  it('arbitrary tx method → enqueue called ≥1 AND enqueue order ≤ write order', async () => {
    await fc.assert(
      fc.asyncProperty(methodArb, gameTypeArb, async (method, gameType) => {
        const { creator, enqueue, writeContract } = buildBundle();

        switch (method) {
          case 'createDuel':
            await creator.createDuel(PLAYER1, PLAYER2, gameType, 1);
            break;
          case 'resolveSkillDuel':
            await creator.resolveSkillDuel(DUEL_ID, 1, REPLAY_HASH);
            break;
          case 'resolveSkillDuelDraw':
            await creator.resolveSkillDuelDraw(DUEL_ID, REPLAY_HASH);
            break;
          case 'cancelDuel':
            await creator.cancelDuel(DUEL_ID);
            break;
          case 'emergencyCancel':
            // Default mocks → simulateContract resolves → status: 'sent'.
            await creator.emergencyCancel(DUEL_ID);
            break;
        }

        // Enqueue invoked AT LEAST once. Strict ≥ check (anti-pattern #8):
        // a refactor that bypassed the queue (write directly) would leave
        // enqueue with 0 calls and break here.
        expect(enqueue).toHaveBeenCalled();

        // Order pin: enqueue STARTS strictly before write — invocationCallOrder
        // increments on call entry, and write happens INSIDE the enqueue
        // callback. R3 simplification: `<` is the tighter semantic (a regression
        // that bypassed enqueue entirely would still satisfy `<=` if both
        // counters were 0 by chance).
        const enqOrder = enqueue.mock.invocationCallOrder[0];
        const writeOrder = writeContract.mock.invocationCallOrder[0];
        expect(enqOrder).toBeLessThan(writeOrder);
      }),
      { numRuns: 30 },
    );
  });
});

// ─── INV-VrfFeeBoundary ────────────────────────────────────────────────
// Constitution §1.2 — skill games skip VRF entirely (value=0n exact);
// VRF games pay a non-zero fee (estimated or fallback). A skill-with-value
// regression burns RON; a VRF-with-zero regression reverts on-chain.

describe('INV-VrfFeeBoundary — value semantics by gameType', () => {
  it('arbitrary gameType → skill=0n exact, VRF>0n', async () => {
    // R1 fix H1: enumerate ALL 5 game types (CHESS + PONG both skill).
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...ALL_GAME_TYPES), async (gameType) => {
        const { creator, simulateContract } = buildBundle();

        await creator.createDuel(PLAYER1, PLAYER2, gameType, 1);

        const simCall = simulateContract.mock.calls[0]?.[0] as { value?: bigint };
        const value = simCall?.value;

        if (isSkill(gameType)) {
          // Strict equality (anti-pattern #8): mutation `value !== 0n`
          // (e.g., passing the estimated fee anyway) would fail this exact
          // check. >0 wouldn't catch a regression that sent vrfFee for skill.
          // Covers BOTH chess and pong via SKILL_GAME_TYPES set.
          expect(value).toBe(0n);
        } else {
          // VRF games: must be strictly positive. Both estimated path and
          // fallback path produce >0n. A regression to 0 would revert
          // on-chain (vault checks msg.value for VRF requests).
          expect(value).toBeGreaterThan(0n);
        }
      }),
      { numRuns: 30 },
    );
  });

  it('VRF readContract fails → fallback parseEther(0.5) (defense in depth)', async () => {
    // Pin the fallback path: even when the on-chain estimator is unreachable,
    // a VRF duel still goes through with a conservative fee. Without this
    // pin, a refactor that propagated the throw would brick createDuel
    // during RPC outages.
    const failingRead = vi.fn().mockRejectedValue(new Error('RPC down'));
    const { creator, simulateContract } = buildBundle({ readContractImpl: failingRead });

    await creator.createDuel(PLAYER1, PLAYER2, 0, 1); // CoinFlip = VRF

    const simCall = simulateContract.mock.calls[0]?.[0] as { value?: bigint };
    expect(simCall?.value).toBe(parseEther('0.5'));
  });
});

// ─── INV-EmergencyCancelDiscriminated ─────────────────────────────────
// Constitution §1.3 — emergencyCancel returns a typed discriminated union
// or throws. Permanent reverts (DuelNotActive, EmergencyCancelTooEarly,
// AccessControl, InsufficientFunds, Ownable) NEVER retry; transient errors
// retry up to 3 attempts with exponential backoff.

describe('INV-EmergencyCancelDiscriminated — typed result + retry semantics', () => {
  it('happy path → { sent, txHash } + exactly 1 enqueue (no retry on success)', async () => {
    // R1 fix H2: pin the success branch of the discriminated union. The
    // constitution names 'sent' first in `{ sent | already_handled | too_early }`,
    // so the property MUST cover it. Without this, a regression that
    // optimistically retried successful tx (e.g., misclassifying success as
    // transient and re-enqueueing) would not be caught.
    const { creator, enqueue } = buildBundle();

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'sent', txHash: TX_HASH });
    // Strict count (anti-pattern #8): retry-on-success would be > 1.
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('DuelNotActive revert → { already_handled } + exactly 1 enqueue (no retry)', async () => {
    const failingSim = vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive'));
    const { creator, enqueue } = buildBundle({ simulateImpl: failingSim });

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'already_handled' });
    // Strict count (anti-pattern #8): retry-on-permanent would call enqueue
    // 3 times. Idempotent on consecutive emergencyCancel of same duel.
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('EmergencyCancelTooEarly revert → { too_early } + exactly 1 enqueue', async () => {
    const failingSim = vi.fn().mockRejectedValue(new Error('reverted: EmergencyCancelTooEarly'));
    const { creator, enqueue } = buildBundle({ simulateImpl: failingSim });

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'too_early' });
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('arbitrary permanent revert → throws + exactly 1 enqueue (no retry)', async () => {
    // Pinned to the SUT's PERMANENT_REVERTS list (creator.ts L414-420).
    // DuelNotActive and EmergencyCancelTooEarly have their own discriminated
    // paths above; the rest throw and must NOT retry. R3 simplification:
    // numRuns=5 instead of 15 — domain has 3 elements, oversample doesn't
    // strengthen the assertion.
    const permanentArb = fc.constantFrom('AccessControl', 'InsufficientFunds', 'Ownable');

    await fc.assert(
      fc.asyncProperty(permanentArb, async (revert) => {
        const failingSim = vi.fn().mockRejectedValue(new Error(`reverted: ${revert}`));
        const { creator, enqueue } = buildBundle({ simulateImpl: failingSim });

        await expect(creator.emergencyCancel(DUEL_ID)).rejects.toThrow(revert);

        // Permanent → no retry. A mutation that loosened the permanent
        // check (e.g., dropped one item from PERMANENT_REVERTS) would
        // result in 3 enqueues for that error class.
        expect(enqueue).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 5 },
    );
  });

  it('transient error → exactly 3 enqueues (retry exhausted) + throws final', async () => {
    vi.useFakeTimers();
    const failingSim = vi.fn().mockRejectedValue(new Error('network timeout'));
    const { creator, enqueue } = buildBundle({ simulateImpl: failingSim });

    // Attach catch immediately to prevent unhandled rejection during the
    // backoff windows (1s, 2s).
    const promise = creator.emergencyCancel(DUEL_ID).catch((e: Error) => e);

    // Total backoff = 1s + 2s + execution overhead. 5s flushes both timers.
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await promise;

    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('network timeout');
    // Strict count: maxAttempts = 3. A mutation `< maxAttempts` → 2,
    // `<= maxAttempts` → 4. Pinned exact.
    expect(enqueue).toHaveBeenCalledTimes(3);
  });
});
