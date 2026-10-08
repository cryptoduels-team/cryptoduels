import { BaseError, ContractFunctionRevertedError } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT } from '../__tests__/factories/constants.js';

import { makeRecoveryDeps } from '../__tests__/factories/recovery-deps.js';
import { logger } from '../logger.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  type RecoveryDeps,
  resetBotRecoveryState,
} from './bot-recovery.js';

// --- Mock logger ---
vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// --- Mock viem wallet creation (prevent real crypto ops) ---
vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    createWalletClient: vi.fn(() => ({
      writeContract: vi.fn(),
    })),
    formatEther: actual.formatEther,
    http: vi.fn(),
  };
});

vi.mock('viem/accounts', () => ({
  privateKeyToAccount: vi.fn(() => ({
    address: '0xBOTBOTBOTBOTBOTBOTBOTBOTBOTBOTBOTBOTBOTB',
    signMessage: vi.fn(),
    signTransaction: vi.fn(),
    signTypedData: vi.fn(),
    type: 'local',
    publicKey: '0x00',
    source: 'privateKey',
  })),
}));

vi.mock('../operator/abi.js', () => ({
  DUEL_FIELD: {
    PLAYER1: 0,
    PLAYER2: 1,
    AMOUNT: 2,
    GAME_TYPE: 3,
    TIER: 4,
    STATUS: 5,
    CREATED_BLOCK: 6,
    VRF_REQUEST_HASH: 7,
  },
  vaultAbi: [],
}));

const BOT_ADDRESS = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;

describe('bot-recovery unit tests', () => {
  beforeEach(() => {
    resetBotRecoveryState();
    vi.clearAllMocks();
  });

  afterEach(() => {
    resetBotRecoveryState();
    vi.restoreAllMocks();
  });

  describe('isBotDisabledByRecovery', () => {
    it('returns false by default after reset', () => {
      expect(isBotDisabledByRecovery()).toBe(false);
    });

    it('returns true after 3 consecutive recovery failures', async () => {
      const deps: RecoveryDeps = {
        matchmaking: { clearDuel: vi.fn() } as unknown as RecoveryDeps['matchmaking'],
        publicClient: {
          readContract: vi.fn(async () => 0n), // duelCounter = 0 → no duels → incrementFailure
        } as unknown as RecoveryDeps['publicClient'],
        config: {
          vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          botPrivateKey: '0x1234',
          chainId: 202601,
          roninRpcUrl: 'https://test.rpc',
        } as unknown as RecoveryDeps['config'],
      };

      const originalDateNow = Date.now;
      let mockTime = 100_000; // Must start > RECOVERY_COOLDOWN_MS (60s)
      Date.now = () => mockTime;

      // Attempt 1 — duelCounter=0 → no duels → incrementFailure
      const r1 = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(r1).toBe(false);
      expect(isBotDisabledByRecovery()).toBe(false);

      // Attempt 2 — advance time past cooldown
      mockTime += 61_000;
      const r2 = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(r2).toBe(false);
      expect(isBotDisabledByRecovery()).toBe(false);

      // Attempt 3 — should hit MAX_RECOVERY_FAILURES (3)
      mockTime += 61_000;
      const r3 = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(r3).toBe(false);
      expect(isBotDisabledByRecovery()).toBe(true);

      Date.now = originalDateNow;
    });
  });

  describe('resetBotRecoveryState', () => {
    it('clears disabled state and failure counters', async () => {
      // First, get the bot into disabled state
      const deps: RecoveryDeps = {
        matchmaking: { clearDuel: vi.fn() } as unknown as RecoveryDeps['matchmaking'],
        publicClient: {
          readContract: vi.fn(async () => 0n),
        } as unknown as RecoveryDeps['publicClient'],
        config: {
          vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          botPrivateKey: '0x1234',
          chainId: 202601,
          roninRpcUrl: 'https://test.rpc',
        } as unknown as RecoveryDeps['config'],
      };

      const originalDateNow = Date.now;
      let mockTime = 100_000;
      Date.now = () => mockTime;

      // 3 failures to disable
      await attemptBotRecovery(BOT_ADDRESS, deps);
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDRESS, deps);
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(isBotDisabledByRecovery()).toBe(true);

      // Reset clears everything
      resetBotRecoveryState();
      expect(isBotDisabledByRecovery()).toBe(false);

      Date.now = originalDateNow;
    });
  });

  describe('attemptBotRecovery', () => {
    it('returns false when called within cooldown period (rate limiting)', async () => {
      const deps: RecoveryDeps = {
        matchmaking: { clearDuel: vi.fn() } as unknown as RecoveryDeps['matchmaking'],
        publicClient: {
          readContract: vi.fn(async () => 0n),
        } as unknown as RecoveryDeps['publicClient'],
        config: {
          vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          botPrivateKey: '0x1234',
          chainId: 202601,
          roninRpcUrl: 'https://test.rpc',
        } as unknown as RecoveryDeps['config'],
      };

      const originalDateNow = Date.now;
      let mockTime = 100_000;
      Date.now = () => mockTime;

      // First call succeeds (returns false because no duels, but runs)
      const result1 = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(result1).toBe(false);

      // Second call within 60s → rate limited
      mockTime += 30_000; // only 30s later
      const result2 = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(result2).toBe(false);

      // Verify readContract was only called once (second call was rate-limited)
      expect(deps.publicClient.readContract).toHaveBeenCalledTimes(1);

      Date.now = originalDateNow;
    });

    it('BR-U01 receipt.status === "reverted" (no throw) → tx_reverted log + incrementFailure', async () => {
      // Inject walletClient explicitly so writeContract returns a usable txHash;
      // the receipt mock from makeRecoveryDeps then drives the reverted-status branch.
      const writeContract = vi.fn().mockResolvedValue('0xabcd' as `0x${string}`);
      const baseDeps = makeRecoveryDeps({ receiptStatus: 'reverted' });
      const deps: RecoveryDeps = {
        ...baseDeps,
        walletClient: {
          client: { writeContract } as unknown as NonNullable<
            RecoveryDeps['walletClient']
          >['client'],
          account: { address: BOT_ADDRESS } as unknown as NonNullable<
            RecoveryDeps['walletClient']
          >['account'],
        },
      };

      // Use BOT from factories so scanForStuckDuel matches the mocked duel tuple (which uses BOT as player1)
      const r = await attemptBotRecovery(BOT, deps);
      expect(r).toBe(false);

      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'bot:recovery:tx_reverted',
        expect.objectContaining({ botAddress: BOT }),
      );
      // recoveryFailures incremented but not yet at threshold
      expect(isBotDisabledByRecovery()).toBe(false);
    });

    it('BR-U02 extractRevertName prefers ABI-decoded errorName over raw message', async () => {
      // Build a real viem error chain: BaseError → ContractFunctionRevertedError with errorName.
      // `extractRevertName` walks BaseError chains looking for CFRE.data.errorName.
      // If decoded name "NotDuelParticipant" is preferred, the bot is disabled
      // IMMEDIATELY (not after 3 failures). This distinguishes BR-U02 from a
      // raw-message match path that would still work via the rawMsg fallback.
      const reverted = new ContractFunctionRevertedError({
        abi: [],
        functionName: 'cancelDuel',
        message: 'cancel reverted',
      });
      // Force ABI-decoded errorName — what `extractRevertName` reads.
      (reverted as unknown as { data: { errorName: string } }).data = {
        errorName: 'NotDuelParticipant',
      };
      const wrapped = new BaseError('cancel reverted', { cause: reverted });

      const deps = makeRecoveryDeps({ cancelSimulateError: wrapped });

      // Use BOT from factories so scanForStuckDuel matches the mocked duel tuple
      const r = await attemptBotRecovery(BOT, deps);
      expect(r).toBe(false);

      // NotDuelParticipant disables IMMEDIATELY on first occurrence —
      // proves the ABI-decoded name was preferred (not "BaseError: cancel reverted").
      expect(isBotDisabledByRecovery()).toBe(true);
    });

    it('returns false immediately when bot is already disabled', async () => {
      // We use the same pattern as the isBotDisabledByRecovery test to get disabled
      const deps: RecoveryDeps = {
        matchmaking: { clearDuel: vi.fn() } as unknown as RecoveryDeps['matchmaking'],
        publicClient: {
          readContract: vi.fn(async () => 0n),
        } as unknown as RecoveryDeps['publicClient'],
        config: {
          vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          botPrivateKey: '0x1234',
          chainId: 202601,
          roninRpcUrl: 'https://test.rpc',
        } as unknown as RecoveryDeps['config'],
      };

      const originalDateNow = Date.now;
      let mockTime = 100_000;
      Date.now = () => mockTime;

      // 3 failures to disable
      await attemptBotRecovery(BOT_ADDRESS, deps);
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDRESS, deps);
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDRESS, deps);

      // Verify disabled
      expect(isBotDisabledByRecovery()).toBe(true);

      // Create fresh mock to track new calls
      const freshReadContract = vi.fn(async () => 0n);
      const freshDeps: RecoveryDeps = {
        matchmaking: { clearDuel: vi.fn() } as unknown as RecoveryDeps['matchmaking'],
        publicClient: {
          readContract: freshReadContract,
        } as unknown as RecoveryDeps['publicClient'],
        config: deps.config,
      };

      // Next attempt after cooldown → disabled check comes after rate limit
      // The function checks rate limit first, then disabled state
      mockTime += 61_000;
      const result = await attemptBotRecovery(BOT_ADDRESS, freshDeps);
      expect(result).toBe(false);

      // readContract should NOT be called — disabled check prevents scan
      expect(freshReadContract).not.toHaveBeenCalled();

      Date.now = originalDateNow;
    });
  });
});
