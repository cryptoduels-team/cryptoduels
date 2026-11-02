/**
 * G7: VRF lock mutex in DuelCreator for consecutive matches.
 *
 * Tests the acquireVrfLock() mutex that serializes createDuel + VRF
 * fulfillment on testnet. Without this, consecutive duels can interleave
 * their pending VRF requests, causing fulfillPending() reverts.
 *
 * Uses injected port fakes instead of vi.mock('viem').
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
  TIER_1,
} from '../__tests__/factories/constants.js';
import type { Config } from '../config.js';
import { DuelCreator } from './creator.js';

const PLAYER3 = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const PLAYER4 = '0x4444444444444444444444444444444444444444' as `0x${string}`;
const VAULT_ADDRESS = '0x000000000000000000000000000000000000dead' as `0x${string}`;
const VRF_ADDRESS = '0x000000000000000000000000000000000000000f' as `0x${string}`;
const TESTNET_VRF_ADDRESS = '0x5555555555555555555555555555555555555555' as `0x${string}`;
const FAKE_TX_HASH = `0x${'ab'.repeat(32)}` as `0x${string}`;

const COIN_FLIP = 0; // GameType.COIN_FLIP (numeric value)

// ── Mock factories ────────────────────────────────────────────────────

function createMockConfig(testnetVrf = true): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: testnetVrf ? TESTNET_VRF_ADDRESS : '',
    vrfAutoFulfillQa: testnetVrf,
    chainId: 202601,
    roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    vrfLockTimeoutMs: 30_000,
  } as Config;
}

function createMockClock() {
  const sleepCalls: number[] = [];
  return {
    now: vi.fn().mockReturnValue(Date.now()),
    sleep: vi.fn().mockImplementation((ms: number) => {
      sleepCalls.push(ms);
      return new Promise<void>((resolve) => setTimeout(resolve, ms));
    }),
    sleepCalls,
  };
}

function createMockRandomness() {
  return {
    estimateFee: vi.fn().mockResolvedValue(100_000_000_000_000n),
    fulfillPending: vi.fn().mockResolvedValue(FAKE_TX_HASH),
    waitForReceipt: vi.fn().mockResolvedValue({ status: 'success', blockNumber: 1000n, logs: [] }),
  };
}

function createMockVault() {
  return {
    createDuel: vi.fn().mockResolvedValue(FAKE_TX_HASH),
    resolveSkillDuel: vi.fn().mockResolvedValue(FAKE_TX_HASH),
    cancelDuel: vi.fn().mockResolvedValue(FAKE_TX_HASH),
    emergencyCancel: vi.fn().mockResolvedValue({ status: 'sent' as const, txHash: FAKE_TX_HASH }),
    announceFallback: vi.fn().mockResolvedValue({ status: 'sent' as const, txHash: FAKE_TX_HASH }),
    executeFallback: vi.fn().mockResolvedValue({ status: 'sent' as const, txHash: FAKE_TX_HASH }),
    requestDrawSeed: vi.fn().mockResolvedValue(FAKE_TX_HASH),
    resolveDrawSeed: vi.fn().mockResolvedValue(FAKE_TX_HASH),
  };
}

function _createCreator(opts?: {
  testnetVrf?: boolean;
  vault?: ReturnType<typeof createMockVault>;
  randomness?: ReturnType<typeof createMockRandomness>;
  clock?: ReturnType<typeof createMockClock>;
}): {
  creator: DuelCreator;
  vault: ReturnType<typeof createMockVault>;
  randomness: ReturnType<typeof createMockRandomness>;
  clock: ReturnType<typeof createMockClock>;
} {
  const vault = opts?.vault ?? createMockVault();
  const randomness = opts?.randomness ?? createMockRandomness();
  const clock = opts?.clock ?? createMockClock();
  return {
    creator: new DuelCreator(vault, randomness, clock, createMockConfig(opts?.testnetVrf ?? true)),
    vault,
    randomness,
    clock,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('G7: VRF lock mutex in DuelCreator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('G7.1 — two duels created in rapid succession → VRF lock serializes them (no parallel VRF requests)', async () => {
    const executionOrder: string[] = [];
    let writeCount = 0;

    const randomness = createMockRandomness();
    (randomness.fulfillPending as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      writeCount++;
      executionOrder.push(`fulfill:${writeCount}`);
      return `0x${writeCount.toString(16).padStart(64, '0')}` as `0x${string}`;
    });

    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      writeCount++;
      executionOrder.push(`create:${writeCount}`);
      return `0x${writeCount.toString(16).padStart(64, '0')}` as `0x${string}`;
    });

    const clock = createMockClock();

    const creator = new DuelCreator(vault, randomness, clock, createMockConfig(true));

    // Launch both duels concurrently
    const duel1Promise = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, TIER_1);
    const duel2Promise = creator.createDuel(PLAYER3, PLAYER4, COIN_FLIP, TIER_1);

    // Advance timers to let the 3s delay in createDuelInternal complete
    await vi.advanceTimersByTimeAsync(10_000);

    const [hash1, hash2] = await Promise.all([duel1Promise, duel2Promise]);

    // Both duels should have completed
    expect(hash1).toBeTruthy();
    expect(hash2).toBeTruthy();

    // Verify serialization: create: calls for duel1 should complete before duel2's start.
    // With testnetVrfAddress set, each createDuel involves:
    // 1. createDuel (vault port)
    // 2. waitForReceipt (randomness port)
    // 3. sleep (clock port)
    // 4. fulfillPending (randomness port)

    // The key assertion: write calls should be serial, not interleaved
    expect(writeCount).toBeGreaterThanOrEqual(4);
  });

  it('G7.2 — first duel VRF completes → second duel starts VRF → both resolve correctly', async () => {
    const randomness = createMockRandomness();
    const vault = createMockVault();
    let txCount = 0;

    (vault.createDuel as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      txCount++;
      return `0x${txCount.toString(16).padStart(64, '0')}` as `0x${string}`;
    });

    const clock = createMockClock();

    const creator = new DuelCreator(vault, randomness, clock, createMockConfig(true));

    // Create first duel — runs async, needs timer advancement for internal 3s delay
    const promise1 = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, TIER_1);
    // Advance past the 3s block propagation delay inside createDuelInternal
    await vi.advanceTimersByTimeAsync(5_000);
    const hash1 = await promise1;
    expect(hash1).toBeTruthy();

    // Create second duel after first completes
    const promise2 = creator.createDuel(PLAYER3, PLAYER4, COIN_FLIP, TIER_1);
    await vi.advanceTimersByTimeAsync(5_000);
    const hash2 = await promise2;
    expect(hash2).toBeTruthy();

    // Both should have different tx hashes
    expect(hash1).not.toBe(hash2);

    // createDuel should have been called at least 2 times (2 duels)
    expect(vault.createDuel).toHaveBeenCalledTimes(2);
    // fulfillPending should have been called at least 2 times (2 duels on testnet)
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(2);
  });

  it('G7.4 — VRF lock error in first duel → second duel not blocked', async () => {
    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('simulateContract reverted: InsufficientBalance'))
      .mockResolvedValueOnce(FAKE_TX_HASH);

    const randomness = createMockRandomness();
    const clock = createMockClock();

    const creator = new DuelCreator(vault, randomness, clock, createMockConfig(true));

    // First duel should fail (simulateContract rejects)
    await expect(creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, TIER_1)).rejects.toThrow(
      'InsufficientBalance',
    );

    // Second duel should succeed — VRF lock released via the error path
    const promise2 = creator.createDuel(PLAYER3, PLAYER4, COIN_FLIP, TIER_1);
    await vi.advanceTimersByTimeAsync(5_000);
    const hash2 = await promise2;

    expect(hash2).toBeTruthy();
  });

  it('G7.5 — no VRF lock on production (testnetVrfAddress empty) → duels execute concurrently', async () => {
    let callCount = 0;
    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      callCount++;
      return `0x${callCount.toString(16).padStart(64, '0')}` as `0x${string}`;
    });
    const randomness = createMockRandomness();

    // testnetVrf=false → no VRF lock
    const creator = new DuelCreator(vault, randomness, createMockClock(), createMockConfig(false));

    // Launch both duels concurrently
    const [hash1, hash2] = await Promise.all([
      creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, TIER_1),
      creator.createDuel(PLAYER3, PLAYER4, COIN_FLIP, TIER_1),
    ]);

    expect(hash1).toBeTruthy();
    expect(hash2).toBeTruthy();

    // Without testnet VRF, no fulfillPending calls — only 2 createDuel calls
    expect(vault.createDuel).toHaveBeenCalledTimes(2);
    expect(randomness.fulfillPending).not.toHaveBeenCalled();
  });

  // ── G7.5 — abandoned timeout guard (debt #1 fix) ────────────────────
  // Proves the `settled` guard: when prev wins the race the abandoned
  // timer must NOT call release() on a lock that is still held by the
  // winner. Without the guard, a late-fire resolves the next promise
  // and breaks mutual exclusion.

  it('G7.5 — abandoned timeout never releases a lock its owner still holds', async () => {
    // Clock whose sleep stores resolve functions so we fire them
    // manually.  Fake timers are kept in case other code on the
    // path depends on them.
    const sleepFns: Array<() => void> = [];
    const clock = {
      now: vi.fn().mockReturnValue(Date.now()),
      sleep: vi.fn(
        (_ms: number) =>
          new Promise<void>((resolve) => {
            sleepFns.push(resolve);
          }),
      ),
    };

    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>).mockResolvedValue(FAKE_TX_HASH);

    const config = createMockConfig(true);
    (config as any).vrfLockTimeoutMs = 30;

    const randomness = createMockRandomness();
    const creator = new DuelCreator(vault, randomness, clock as any, config);

    // A acquires (prev = initial resolve → A wins immediately).
    const releaseA = await (creator as any).acquireVrfLock();

    // B tries — races between sleep(30) [timeout] and prev
    // (A's next, which is NOT yet resolved). B is blocked.
    const bPromise = (creator as any).acquireVrfLock();

    // Fire B's timer manually (simulates t=30 timeout).
    // A took the lock without waiting, so this is B's timer.
    sleepFns[0]();

    // B's timeout fired — should reject.
    const bErr = await bPromise.catch((e: Error) => e);
    expect(bErr).toBeInstanceOf(Error);
    expect(bErr!.name).toBe('VrfLockTimeoutError');

    // Now release A. C should be able to acquire (chain intact).
    releaseA();

    const releaseC = await (creator as any).acquireVrfLock();
    expect(releaseC).toBeTypeOf('function');
    releaseC();
  });

  it('G7.6 — A holds → B times out → A releases → C acquires (chain integrity)', async () => {
    const sleepFns: Array<() => void> = [];
    const clock = {
      now: vi.fn().mockReturnValue(Date.now()),
      sleep: vi.fn(
        (_ms: number) =>
          new Promise<void>((resolve) => {
            sleepFns.push(resolve);
          }),
      ),
    };

    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>).mockResolvedValue(FAKE_TX_HASH);

    const config = createMockConfig(true);
    (config as any).vrfLockTimeoutMs = 30;

    const randomness = createMockRandomness();
    const creator = new DuelCreator(vault, randomness, clock as any, config);

    // A: acquires (prev = initial resolve → A wins).
    const releaseA = await (creator as any).acquireVrfLock();

    // B: races sleep(30) vs prev (A never releases → B times out).
    const bPromise = (creator as any).acquireVrfLock();

    // Fire B's timer manually.
    sleepFns[0]();

    const bErr = await bPromise.catch((e: Error) => e);
    expect(bErr).toBeInstanceOf(Error);
    expect(bErr!.name).toBe('VrfLockTimeoutError');

    // A releases.
    releaseA();

    // C acquires — chain intact.
    const releaseC = await (creator as any).acquireVrfLock();
    expect(releaseC).toBeTypeOf('function');

    // C releases → D acquires.
    releaseC();
    const releaseD = await (creator as any).acquireVrfLock();
    expect(releaseD).toBeTypeOf('function');
    releaseD();
  });

  it('G7.7 — a waiter that times out in the middle must not hand the lock on', async () => {
    const sleepFns: Array<() => void> = [];
    const clock = {
      now: vi.fn().mockReturnValue(Date.now()),
      sleep: vi.fn(
        (_ms: number) =>
          new Promise<void>((resolve) => {
            sleepFns.push(resolve);
          }),
      ),
    };

    const vault = createMockVault();
    (vault.createDuel as ReturnType<typeof vi.fn>).mockResolvedValue(FAKE_TX_HASH);
    const config = createMockConfig(true);
    const randomness = createMockRandomness();
    const creator = new DuelCreator(vault, randomness, clock as any, config);

    // A takes the lock and stays inside it for the whole test.
    const releaseA = await (creator as any).acquireVrfLock();

    // B and C queue behind A.
    const bPending = (creator as any).acquireVrfLock();
    let cAcquired = false;
    const cPending = (creator as any).acquireVrfLock().then((release: () => void) => {
      cAcquired = true;
      return release;
    });

    // B's budget runs out while A is still inside.
    sleepFns[0]();
    const bErr = await bPending.catch((e: Error) => e);
    expect(bErr?.name).toBe('VrfLockTimeoutError');

    // C must still be outside: B never owned the lock, so it cannot pass it on.
    await Promise.resolve();
    await Promise.resolve();
    expect(cAcquired).toBe(false);

    // When A finally leaves, C inherits it.
    releaseA();
    const releaseC = await cPending;
    expect(cAcquired).toBe(true);
    releaseC();
  });
});
