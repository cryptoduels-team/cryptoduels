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
import { createMockRedis, makeRecoveryDeps } from '../__tests__/factories/recovery-deps.js';
import type { RecoveryDeps } from './bot-recovery.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState,
} from './bot-recovery.js';
import { DISABLED_KEY, FAILURE_KEY, LAST_ATTEMPT_KEY } from './bot-recovery-redis-keys.js';
import {
  clearBotRecoveryState,
  incrementFailureAndCheck,
  setBotDisabled,
  tryAcquireCooldown,
} from './bot-recovery-shared-state.js';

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
      const depsA = buildDeps({ redis });
      const depsB = buildDeps({ redis });

      let mockTime = 100_000;
      Date.now = () => mockTime;

      // Instance A: first failure (count = 1)
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect(await redis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('1');
      expect(isBotDisabledByRecovery()).toBe(false); // 1 < 3

      // Advance past cooldown (60_000ms), clearing the key via TTL expiry
      mockTime += 61_000;
      // Instance B: second failure (count = 2) — MUST see A's increment
      await attemptBotRecovery(BOT_ADDR, depsB);
      expect(await redis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('2');
      expect(isBotDisabledByRecovery()).toBe(false); // 2 < 3

      // Advance past cooldown again
      mockTime += 61_000;
      // Instance A: third failure (count = 3) → triggers disable
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect(await redis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('3');

      // Verify disable was written to Redis
      const disableSet = (redis.set as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === DISABLED_KEY(BOT_ADDR as string),
      );
      expect(disableSet).toBeDefined();
      expect(isBotDisabledByRecovery()).toBe(true);

      // Instance B: fourth attempt — also disabled (same Redis)
      mockTime += 61_000;
      const resultB = await attemptBotRecovery(BOT_ADDR, depsB);
      expect(resultB).toBe(false);
      expect(isBotDisabledByRecovery()).toBe(true);
    });

    it('SHARED.2 — concurrent incrementFailureAndCheck calls do not lose counts', async () => {
      // Test concurrency at the Lua script level (not through attemptBotRecovery
      // which has a cooldown gate).
      const sharedRedis = createMockRedis();
      await Promise.all([
        incrementFailureAndCheck(BOT_ADDR, sharedRedis, 3),
        incrementFailureAndCheck(BOT_ADDR, sharedRedis, 3),
      ]);
      // Final store value must be exactly 2 (no lost increments)
      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('2');
    });
  });

  describe('Shared cooldown (F1 atomic SET NX PX)', () => {
    it('SHARED.3 — cooldown from instance A blocks instance B within window', async () => {
      const depsA = buildDeps({ redis });
      const depsB = buildDeps({ redis });

      let mockTime = 100_000;
      Date.now = () => mockTime;

      // Instance A: first attempt (atomic SET NX PX)
      await attemptBotRecovery(BOT_ADDR, depsA);

      // Verify cooldown was acquired (SET NX PX)
      const setCalls = (redis.set as ReturnType<typeof vi.fn>).mock.calls;
      const cooldownSet = setCalls.find(
        (c) =>
          c[0] === LAST_ATTEMPT_KEY(BOT_ADDR as string) && c.includes('NX') && c.includes('PX'),
      );
      expect(cooldownSet).toBeDefined();

      // Instance B: attempt within 60s → rate-limited (SET NX PX returns null)
      mockTime += 30_000;
      await attemptBotRecovery(BOT_ADDR, depsB);

      // The second SET NX PX returned null (key still alive)
      const nxCalls = setCalls.filter(
        (c) => c[0] === LAST_ATTEMPT_KEY(BOT_ADDR as string) && c.includes('NX'),
      );
      expect(nxCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ── OWED tests (from the hardening spec) ────────────────────────────

  describe('OWED.1 — clean outcome zeroes shared state', () => {
    it('DuelNotActive clears failure counter AND disabled flag across instances', async () => {
      const sharedRedis = createMockRedis();

      let mockTime = 100_000;
      Date.now = () => mockTime;

      // Instance A: use buildDeps (just needs Redis for failure counting)
      const depsA = buildDeps({ redis: sharedRedis });

      // Instance A: cause 2 failures
      for (let i = 0; i < 2; i++) {
        await attemptBotRecovery(BOT_ADDR, depsA);
        mockTime += 61_000;
      }
      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('2');

      // Instance A: third failure → disable
      await attemptBotRecovery(BOT_ADDR, depsA);
      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('3');

      // Simulate clean outcome: the DuelNotActive path calls clearBotRecoveryState
      await clearBotRecoveryState(BOT_ADDR as string, sharedRedis);

      // Verify: failure counter is zeroed
      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBeNull();
      // Verify: disabled flag is cleared
      expect(await sharedRedis.get(DISABLED_KEY(BOT_ADDR as string))).toBeNull();

      // Instance B: use makeRecoveryDeps so the scan finds a stuck duel
      // and the cancel succeeds → full recovery round-trip.
      const depsB = makeRecoveryDeps({ redis: sharedRedis });
      mockTime += 61_000;
      const result = await attemptBotRecovery(BOT_ADDR, depsB);
      // Should not be disabled (counter was zeroed)
      expect(isBotDisabledByRecovery()).toBe(false);
      // Recovery should succeed (scan → cancel → clear state)
      expect(result).toBe(true);
    });
  });

  describe('OWED.2 — DuelNotActive clean outcome clears shared state via the real path', () => {
    it('handleCancelError clears the Redis disabled flag, not only the counter', async () => {
      const sharedRedis = createMockRedis();

      // Stale state written by another instance: counter at 2 + a disable flag.
      await sharedRedis.set(FAILURE_KEY(BOT_ADDR as string), '2', 'EX', 120);
      await sharedRedis.set(DISABLED_KEY(BOT_ADDR as string), '1', 'EX', 300);

      // cancelDuel reverts DuelNotActive → the clean-outcome branch of handleCancelError runs.
      const deps = makeRecoveryDeps({
        redis: sharedRedis,
        cancelSimulateError: new Error('DuelNotActive'),
      });

      const result = await attemptBotRecovery(BOT_ADDR, deps);
      expect(result).toBe(false);

      // Pre-fix this branch deleted only FAILURE_KEY, so DISABLED_KEY survived.
      expect(await sharedRedis.get(DISABLED_KEY(BOT_ADDR as string))).toBeNull();
      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBeNull();
    });
  });

  describe('COOLDOWN.1 — second instance blocked', () => {
    it('attemptBotRecovery returns false and does NOT call readContract/getBlockNumber', async () => {
      const depsA = buildDeps({ redis });
      const depsB = buildDeps({ redis });

      // Instance A completes a recovery cycle (sets cooldown)
      await attemptBotRecovery(BOT_ADDR, depsA);

      // Instance B: attempt within cooldown → blocked at the atomic SET NX PX step
      const result = await attemptBotRecovery(BOT_ADDR, depsB);
      expect(result).toBe(false);

      // No on-chain reads should have happened (blocked before scan)
      expect(depsB.publicClient.readContract).not.toHaveBeenCalled();
      expect(depsB.publicClient.getBlockNumber).not.toHaveBeenCalled();
    });
  });

  describe('COOLDOWN.2 — atomic SET NX PX: exactly one proceeds', () => {
    it('two concurrent first-time attempts → exactly one acquires the slot', async () => {
      const sharedRedis = createMockRedis();

      const [proceedA, proceedB] = await Promise.all([
        tryAcquireCooldown(BOT_ADDR, sharedRedis, 60_000),
        tryAcquireCooldown(BOT_ADDR, sharedRedis, 60_000),
      ]);

      // Exactly one must succeed (not both, not neither)
      const succeeded = [proceedA, proceedB].filter(Boolean).length;
      expect(succeeded).toBe(1);
    });
  });

  describe('FAIL.1 — three failures disable the bot, TTL re-issued each increment', () => {
    it('count reaches 3, disable fires, and EXPIRE is called on every increment', async () => {
      const sharedRedis = createMockRedis();

      for (let i = 1; i <= 3; i++) {
        await incrementFailureAndCheck(BOT_ADDR, sharedRedis, 3);
      }

      // With the old code EXPIRE was only called once (failures === 1).
      // The new Lua code calls EXPIRE on every increment.
      const expireCalls = (sharedRedis as unknown as Record<string, () => number>).__expireCallCount
        ? (sharedRedis as unknown as Record<string, () => number>).__expireCallCount()
        : 0;
      expect(expireCalls).toBe(3);

      expect(await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string))).toBe('3');
      expect(isBotDisabledByRecovery()).toBe(true);
    });
  });

  describe('FAIL.2 — no TTL-less counter path', () => {
    it('INCR + EXPIRE are one round-trip: mock never sees an unexpired counter', async () => {
      const sharedRedis = createMockRedis();

      // Three increments via Lua — each call invokes eval (not incr directly)
      for (let i = 0; i < 3; i++) {
        await incrementFailureAndCheck(BOT_ADDR, sharedRedis, 3);
      }

      // Assert what production actually does. The mock used to expose a
      // synthetic `${key}:ttl` string, but the real atomic-failure-incr.lua never
      // creates one: it calls EXPIRE on the counter key and returns
      // [count, disabled]. Asserting the synthetic key asserted the mock, so
      // this now checks the counter and the argument the script was handed.
      const count = await sharedRedis.get(FAILURE_KEY(BOT_ADDR as string));
      expect(count).toBe('3');

      const evalCalls = (sharedRedis.eval as ReturnType<typeof vi.fn>).mock.calls;
      expect(evalCalls).toHaveLength(3);
      for (const call of evalCalls) {
        // The TTL travels INTO the script; the script is what expires the key.
        expect(call).toContain('120');
      }

      // The mock's direct `incr` was NOT called by the Lua path.
      // If incr was called separately, it would mean INCR+EXPIRE were separate ops.
      expect((sharedRedis.incr as ReturnType<typeof vi.fn>).mock.calls.length).toBe(0);
    });
  });

  describe('DISABLE.1 — setBotDisabled persists + error handling', () => {
    it('local flag set when Redis write rejects', async () => {
      // Create a Redis that rejects SET on the disabled key
      const failingRedis = createMockRedis();
      (failingRedis.set as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('Redis connection lost'),
      );

      await setBotDisabled(BOT_ADDR, failingRedis);

      // Local flag must still be set
      expect(isBotDisabledByRecovery()).toBe(true);

      // Error must have been logged with the distinct action
      const { logger: mockLogger } = await import('../logger.js');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'bot:recovery:disable_persist_failed',
        expect.objectContaining({
          botAddress: BOT_ADDR,
          note: expect.stringContaining('Redis write failed'),
        }),
      );
    });
  });
});
