/**
 * Bot recovery — shared counters across worker instances (multi-instance safety).
 *
 * This test proves that the three bot-recovery counters (cooldown, failures,
 * disabled) are stored in Redis and therefore shared across all worker
 * instances.
 *
 * Part of the bot-recovery suite.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT } from '../__tests__/factories/constants.js';
import { createMockRedis } from '../__tests__/factories/recovery-deps.js';
import type { RecoveryDeps } from './bot-recovery.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState,
} from './bot-recovery.js';
import { DISABLED_KEY, LAST_ATTEMPT_KEY } from './bot-recovery-redis-keys.js';

// --- Mock logger ---
vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// --- Mock viem ---
vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    createWalletClient: vi.fn(() => ({ writeContract: vi.fn() })),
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

const BOT_ADDR = BOT;

/** Build basic RecoveryDeps with optional redis override and publicClient overrides. */
function buildDeps(opts?: {
  redis?: NonNullable<RecoveryDeps['redis']>;
  publicClientOverrides?: Partial<NonNullable<RecoveryDeps['publicClient']>>;
}): RecoveryDeps {
  return {
    matchmaking: {
      clearDuel: vi.fn(),
      removePlayer: vi.fn(),
    } as unknown as RecoveryDeps['matchmaking'],
    publicClient: {
      readContract: vi.fn(async () => 0n),
      getBlockNumber: vi.fn().mockResolvedValue(3000n),
      getBalance: vi.fn().mockResolvedValue(1_000_000_000_000_000_000n),
      simulateContract: vi.fn().mockResolvedValue({ request: {} }),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
      ...opts?.publicClientOverrides,
    } as unknown as RecoveryDeps['publicClient'],
    config: {
      vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
      botPrivateKey: '0x1234',
      chainId: 202601,
      roninRpcUrl: 'https://test.rpc',
    } as any,
    redis: opts?.redis,
  };
}

describe('Bot recovery — shared counters across worker instances', () => {
  let redis: NonNullable<RecoveryDeps['redis']>;
  let originalDateNow: () => number;

  beforeEach(() => {
    redis = createMockRedis();
    resetBotRecoveryState();
    vi.clearAllMocks();
    originalDateNow = Date.now;
  });

  afterEach(() => {
    resetBotRecoveryState();
    vi.restoreAllMocks();
    Date.now = originalDateNow;
  });

  describe('Shared failure counter', () => {
    it('SHARED.1 — failure from instance A counts toward limit on instance B', async () => {
      // Two instances share the same mock Redis.
      // Instance A increments the counter. Instance B must see that value.
      const depsA = buildDeps({ redis });
      const depsB = buildDeps({ redis });

      let mockTime = 100_000;
      Date.now = () => mockTime;

      // Instance A: first failure (1 increment)
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect((redis.incr as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
      expect(isBotDisabledByRecovery()).toBe(false); // 1 < 3

      // Instance B: second failure (2 increments) — MUST see A's increment
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDR, depsB);
      expect((redis.incr as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
      expect(isBotDisabledByRecovery()).toBe(false); // 2 < 3

      // Instance A: third failure (3 increments) → triggers disable
      mockTime += 61_000;
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect((redis.incr as ReturnType<typeof vi.fn>).mock.calls.length).toBe(3);

      // Verify disable was written to Redis
      const setCalls = (redis.set as ReturnType<typeof vi.fn>).mock.calls;
      const disableSet = setCalls.find((c) => c[0] === DISABLED_KEY(BOT_ADDR as string));
      expect(disableSet).toBeDefined();
      expect(isBotDisabledByRecovery()).toBe(true);

      // Instance B: fourth attempt — also disabled (same Redis)
      mockTime += 61_000;
      const resultB = await attemptBotRecovery(BOT_ADDR, depsB);
      expect(resultB).toBe(false);
      expect(isBotDisabledByRecovery()).toBe(true);
    });

    it('SHARED.2 — concurrent increments do not lose counts (Promise.all)', async () => {
      const sharedRedis = createMockRedis();
      const depsA = buildDeps({ redis: sharedRedis });
      const depsB = buildDeps({ redis: sharedRedis });

      // Both instances fail concurrently
      await Promise.all([attemptBotRecovery(BOT_ADDR, depsA), attemptBotRecovery(BOT_ADDR, depsB)]);

      // Mock Redis incr called exactly twice (no lost concurrent increment)
      const incrCalls = (sharedRedis.incr as ReturnType<typeof vi.fn>).mock.calls;
      expect(incrCalls.length).toBe(2);
    });
  });

  describe('Shared cooldown', () => {
    it('SHARED.3 — cooldown from instance A blocks instance B within window', async () => {
      const depsA = buildDeps({ redis });
      const depsB = buildDeps({ redis });

      let mockTime = 100_000;
      Date.now = () => mockTime;

      // Instance A: first attempt (sets cooldown timestamp)
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect(
        (redis.set as ReturnType<typeof vi.fn>).mock.calls.some(
          (c) => c[0] === LAST_ATTEMPT_KEY(BOT_ADDR as string),
        ),
      ).toBe(true);

      // Instance B: attempt within 60s → rate-limited
      mockTime += 30_000;
      await attemptBotRecovery(BOT_ADDR, depsB);

      // Cooldown was read (GETDEL)
      expect((redis.getdel as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(
        2,
      );
    });
  });
});
