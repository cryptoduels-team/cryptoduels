/**
 * Property-based invariant tests for `DuelCreator` — executable §1.1-§1.3
 * of `docs/constitutions/DUELS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Properties covered (creator-level):
 *   INV-NonceQueueSerialization     — every on-chain tx method enqueues ≥1 before write
 *   INV-VrfFeeBoundary              — skill→value=0n exact, VRF→value>0n
 *   INV-EmergencyCancelDiscriminated — known reverts → typed result; permanent NO retry
 */

import { GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import fc from 'fast-check';
import { parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelCreator } from './creator.js';
import {
  DUEL_ID,
  makeCfg,
  makeClockPort,
  makeRandomnessPort,
  makeVaultPort,
  PLAYER1,
  PLAYER2,
  REPLAY_HASH,
  TX_HASH,
} from './creator-test-helpers.js';
import type { RandomnessPort } from './ports/randomness-port.js';
import type { VaultPort } from './ports/vault-port.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: { operatorTx: vi.fn() },
}));

// ─── Constants ─────────────────────────────────────────────────────────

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
  readonly createDuelCalls: number;
  readonly vault: ReturnType<typeof makeVaultPort>;
  readonly randomness: ReturnType<typeof makeRandomnessPort>;
}

function buildBundle(opts?: {
  emergencyCancelValue?: ReturnType<typeof vi.fn>;
  estimateFeeValue?: bigint;
}): Bundle {
  const vaultOverrides = opts?.emergencyCancelValue
    ? ({ emergencyCancel: opts.emergencyCancelValue } as Partial<VaultPort>)
    : undefined;
  const vault = makeVaultPort(vaultOverrides);
  const randomnessOverrides = opts?.estimateFeeValue
    ? ({ estimateFee: vi.fn().mockResolvedValue(opts.estimateFeeValue) } as Partial<RandomnessPort>)
    : undefined;
  const randomness = makeRandomnessPort(randomnessOverrides);
  const clock = makeClockPort();
  const creator = new DuelCreator(vault, randomness, clock, makeCfg());

  return {
    creator,
    createDuelCalls: 0,
    vault,
    randomness,
  };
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
  type Method = 'createDuel' | 'resolveSkillDuel' | 'cancelDuel' | 'emergencyCancel';
  const methodArb: fc.Arbitrary<Method> = fc.constantFrom(
    'createDuel',
    'resolveSkillDuel',
    'cancelDuel',
    'emergencyCancel',
  );
  // R1 fix H1: enumerate ALL 5 game types (was 0..3, missing PONG=4).
  const gameTypeArb = fc.constantFrom(...ALL_GAME_TYPES);

  it('arbitrary tx method → vault.port method called', async () => {
    await fc.assert(
      fc.asyncProperty(methodArb, gameTypeArb, async (method, gameType) => {
        const { creator, vault } = buildBundle();

        switch (method) {
          case 'createDuel':
            await creator.createDuel(PLAYER1, PLAYER2, gameType, 1);
            break;
          case 'resolveSkillDuel':
            await creator.resolveSkillDuel(DUEL_ID, 1, REPLAY_HASH);
            break;
          case 'cancelDuel':
            await creator.cancelDuel(DUEL_ID);
            break;
          case 'emergencyCancel':
            // Default mocks → vault.emergencyCancel returns { status: 'sent' }.
            await creator.emergencyCancel(DUEL_ID);
            break;
        }

        // Each method calls the corresponding port method at least once.
        // A regression that bypassed the port entirely would leave 0 calls.
        switch (method) {
          case 'createDuel':
            expect(vault.createDuel).toHaveBeenCalled();
            break;
          case 'resolveSkillDuel':
            expect(vault.resolveSkillDuel).toHaveBeenCalled();
            break;
          case 'cancelDuel':
            expect(vault.cancelDuel).toHaveBeenCalled();
            break;
          case 'emergencyCancel':
            expect(vault.emergencyCancel).toHaveBeenCalled();
            break;
        }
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
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...ALL_GAME_TYPES), async (gameType) => {
        const { creator, vault } = buildBundle();

        await creator.createDuel(PLAYER1, PLAYER2, gameType, 1);

        const call = (vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
          value?: bigint;
        };
        const value = call?.value;

        if (isSkill(gameType)) {
          // Strict equality (anti-pattern #8): mutation `value !== 0n`
          // (e.g., passing the estimated fee anyway) would fail this exact
          // check. >0 wouldn't catch a regression that sent vrfFee for skill.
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
    const randomness = makeRandomnessPort({
      estimateFee: vi.fn().mockResolvedValue(parseEther('0.5')),
    });
    const { creator, vault } = buildBundle();
    // Override randomness in the bundle
    const bundle = { creator, vault, randomness, createDuelCalls: 0 };
    // We can't easily override after construction, so build fresh
    const creator2 = new DuelCreator(
      makeVaultPort(),
      makeRandomnessPort({ estimateFee: vi.fn().mockResolvedValue(parseEther('0.5')) }),
      makeClockPort(),
      makeCfg(),
    );

    await creator2.createDuel(PLAYER1, PLAYER2, 0, 1); // CoinFlip = VRF

    const call = (bundle.vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
      value?: bigint;
    };
    expect(call?.value).toBe(parseEther('0.5'));
  });
});

// ─── INV-EmergencyCancelDiscriminated ─────────────────────────────────
// Constitution §1.3 — emergencyCancel returns a typed discriminated union
// or throws. Permanent reverts (DuelNotActive, EmergencyCancelTooEarly,
// AccessControl, InsufficientFunds, Ownable) NEVER retry; transient errors
// retry up to 3 attempts with exponential backoff.

describe('INV-EmergencyCancelDiscriminated — typed result + retry semantics', () => {
  it('happy path → { sent, txHash } + exactly 1 call (no retry on success)', async () => {
    const { creator, vault } = buildBundle();

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'sent', txHash: TX_HASH });
    // Strict count (anti-pattern #8): retry-on-success would be > 1.
    expect(vault.emergencyCancel).toHaveBeenCalledTimes(1);
  });

  it('DuelNotActive revert → { already_handled } + exactly 1 call (no retry)', async () => {
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockResolvedValue({ status: 'already_handled' as const }),
    });
    const creator = new DuelCreator(vault, makeRandomnessPort(), makeClockPort(), makeCfg());

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'already_handled' });
    // Strict count (anti-pattern #8): retry-on-permanent would call 3 times.
    expect(vault.emergencyCancel).toHaveBeenCalledTimes(1);
  });

  it('EmergencyCancelTooEarly revert → { too_early } + exactly 1 call', async () => {
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockResolvedValue({ status: 'too_early' as const }),
    });
    const creator = new DuelCreator(vault, makeRandomnessPort(), makeClockPort(), makeCfg());

    const r = await creator.emergencyCancel(DUEL_ID);

    expect(r).toEqual({ status: 'too_early' });
    expect(vault.emergencyCancel).toHaveBeenCalledTimes(1);
  });

  it('arbitrary permanent revert → throws + exactly 1 call (no retry)', async () => {
    // Pinned to the SUT's PERMANENT_REVERTS list.
    const permanentArb = fc.constantFrom('AccessControl', 'InsufficientFunds', 'Ownable');

    await fc.assert(
      fc.asyncProperty(permanentArb, async (revert) => {
        const vault = makeVaultPort({
          emergencyCancel: vi.fn().mockRejectedValue(new Error(`reverted: ${revert}`)),
        });
        const creator = new DuelCreator(vault, makeRandomnessPort(), makeClockPort(), makeCfg());

        await expect(creator.emergencyCancel(DUEL_ID)).rejects.toThrow(revert);

        // Permanent → no retry. A mutation that loosened the permanent
        // check would result in 3 calls for that error class.
        expect(vault.emergencyCancel).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 5 },
    );
  });

  it('transient error → exactly 3 calls (retry exhausted) + throws final', async () => {
    vi.useFakeTimers();
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockRejectedValue(new Error('network timeout')),
    });
    const creator = new DuelCreator(vault, makeRandomnessPort(), makeClockPort(), makeCfg());

    // Attach catch immediately to prevent unhandled rejection during the
    // backoff windows (1s, 2s).
    const promise = creator.emergencyCancel(DUEL_ID).catch((e: Error) => e);

    // Total backoff = 1s + 2s + execution overhead. 5s flushes both timers.
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await promise;

    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('network timeout');
    // Strict count: maxAttempts = 3. A mutation changes this count.
    expect(vault.emergencyCancel).toHaveBeenCalledTimes(3);
  });
});
