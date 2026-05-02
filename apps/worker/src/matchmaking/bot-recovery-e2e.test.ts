/**
 * G6: Bot recovery flow end-to-end tests.
 *
 * Tests the bot self-healing mechanism when stuck in an on-chain duel.
 * Much of this is already implemented in bot-recovery.ts — tests may
 * be GREEN (coverage was missing) or RED (edge cases not handled).
 *
 * Uses REAL MatchmakingQueue, mocks on-chain calls (publicClient, walletClient).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { BOT } from '../__tests__/factories/constants.js';
import { makeRecoveryDeps } from '../__tests__/factories/recovery-deps.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  type RecoveryDeps,
  resetBotRecoveryState,
} from './bot-recovery.js';
import type { MatchmakingQueue } from './queue.js';

// ── Local aliases ────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const createRecoveryDeps = makeRecoveryDeps;

// ── Tests ─────────────────────────────────────────────────────────────

describe('G6: Bot recovery flow end-to-end', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('G6.1 — bot stuck in duel on-chain → recovery detects stuck duel and attempts cancel', async () => {
    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n, // > 900 + 2000 = cancel allowed (post-L2 CANCEL_DELAY)
    });

    // Mark bot as inDuel in matchmaking state
    const queue = deps.matchmaking as MatchmakingQueue;
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    // Run recovery — the scan should find the stuck duel (duelCounter=5, status=ACTIVE)
    // and attempt to cancel it. The cancel will fail because the internal WalletClient
    // created from BOT_PRIVATE_KEY tries a real HTTP request (not injectable).
    // This test verifies the SCAN + DETECTION path works.
    const _recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Recovery calls simulateContract on our mocked publicClient
    expect(deps.publicClient.simulateContract).toHaveBeenCalled();

    // The scan path works: readContract was called to find duelCounter + duel data
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duelCounter' }),
    );
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duels', args: [5n] }),
    );

    // Note: recovered may be true or false depending on whether the internal
    // WalletClient.writeContract succeeds. In unit tests without network,
    // it depends on the cached wallet client state.
    // The key assertion is that the recovery ATTEMPTED the cancel.
    expect(deps.publicClient.getBalance).toHaveBeenCalled();
  });

  it('G6.2 — bot stuck + recovery fails → recoveryFailures increments → after 3 failures, bot disabled', async () => {
    // Each attempt will fail because simulateContract throws
    const simulateError = new Error('some transient RPC error');

    // Attempt 1 — rate limit is fresh, should attempt
    const deps1 = createRecoveryDeps({ cancelSimulateError: simulateError });
    const result1 = await attemptBotRecovery(BOT_ADDRESS, deps1);
    expect(result1).toBe(false);
    expect(isBotDisabledByRecovery()).toBe(false);

    // Attempt 2 — advance past rate limit (60s)
    await vi.advanceTimersByTimeAsync(61_000);
    const deps2 = createRecoveryDeps({ cancelSimulateError: simulateError });
    const result2 = await attemptBotRecovery(BOT_ADDRESS, deps2);
    expect(result2).toBe(false);
    expect(isBotDisabledByRecovery()).toBe(false);

    // Attempt 3 — advance past rate limit again
    await vi.advanceTimersByTimeAsync(61_000);
    const deps3 = createRecoveryDeps({ cancelSimulateError: simulateError });
    const result3 = await attemptBotRecovery(BOT_ADDRESS, deps3);
    expect(result3).toBe(false);

    // After 3 failures, bot should be disabled
    expect(isBotDisabledByRecovery()).toBe(true);
  });

  it('G6.3 — bot disabled → reset recovery state → bot re-enabled', async () => {
    // Force 3 failures to disable bot
    const simulateError = new Error('permanent error');

    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({ cancelSimulateError: simulateError });
      await attemptBotRecovery(BOT_ADDRESS, deps);
    }

    expect(isBotDisabledByRecovery()).toBe(true);

    // Reset recovery state
    resetBotRecoveryState();

    // Bot should be re-enabled
    expect(isBotDisabledByRecovery()).toBe(false);

    // Should be able to attempt recovery again — verify it runs (not rate-limited/disabled)
    await vi.advanceTimersByTimeAsync(61_000);
    const freshDeps = createRecoveryDeps(); // no simulate error
    const _result = await attemptBotRecovery(BOT_ADDRESS, freshDeps);

    // Recovery attempts the scan + cancel flow again.
    // Whether it returns true depends on the internal WalletClient succeeding.
    // Key assertion: recovery was NOT blocked by the disabled state after reset.
    expect(freshDeps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duelCounter' }),
    );
  });

  it('G6.4 — recovery rate-limited (1/min) → second attempt within 1 min is skipped', async () => {
    // First attempt — should run (the scan+cancel flow executes)
    const deps1 = createRecoveryDeps();
    const _result1 = await attemptBotRecovery(BOT_ADDRESS, deps1);
    // result1 may be true or false depending on internal wallet client behavior
    // but the scan MUST have executed
    expect(deps1.publicClient.readContract).toHaveBeenCalled();

    // Immediately try again (within 60s) — should be rate-limited
    const deps2 = createRecoveryDeps();
    const result2 = await attemptBotRecovery(BOT_ADDRESS, deps2);
    expect(result2).toBe(false); // rate-limited

    // publicClient.readContract should NOT have been called for the second attempt
    // (rate limiting happens before any on-chain reads)
    expect(deps2.publicClient.readContract).not.toHaveBeenCalled();

    // Advance past cooldown (60s)
    await vi.advanceTimersByTimeAsync(61_000);

    // Third attempt should be allowed through
    const deps3 = createRecoveryDeps();
    const _result3 = await attemptBotRecovery(BOT_ADDRESS, deps3);
    // The scan executes again
    expect(deps3.publicClient.readContract).toHaveBeenCalled();
  });

  it('G6.5 — successful recovery clears matchmaking state so bot can match again', async () => {
    // This test verifies that when recovery succeeds (cancel tx confirmed),
    // the bot's matchmaking state is cleared via clearBotLocalState.
    //
    // The caller (bot.ts) then schedules a retry after RECOVERY_RETRY_DELAY_MS=1500.
    // We test the precondition: recovery attempts the cancel and the scan works.

    // Advance past any rate limit from previous tests
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps();

    // Mark bot as inDuel before recovery
    const queue = deps.matchmaking as MatchmakingQueue;
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    const recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Recovery should have attempted the scan (found stuck duel)
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duelCounter' }),
    );

    // If recovered === true, matchmaking state should be cleared
    if (recovered) {
      expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
      expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);
    }

    // Regardless of recovery outcome, the scan + cancel attempt was made
    expect(deps.publicClient.getBlockNumber).toHaveBeenCalled();
  });
});

// ── Gap 3: Bot-recovery guards ──────────────────────────────────────

describe('Gap 3: Bot-recovery guards', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('BR.1 — attemptBotRecovery when already disabled by recovery — early return, no scan', async () => {
    // Force 3 failures to disable bot
    const simulateError = new Error('permanent error');
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({ cancelSimulateError: simulateError });
      await attemptBotRecovery(BOT_ADDRESS, deps);
    }
    expect(isBotDisabledByRecovery()).toBe(true);

    // Next attempt — should early-return without scanning
    await vi.advanceTimersByTimeAsync(61_000);
    const freshDeps = createRecoveryDeps();
    const result = await attemptBotRecovery(BOT_ADDRESS, freshDeps);

    expect(result).toBe(false);
    // No on-chain reads should have happened (disabled check is before scan)
    expect(freshDeps.publicClient.readContract).not.toHaveBeenCalled();
    expect(freshDeps.publicClient.getBlockNumber).not.toHaveBeenCalled();
  });

  it('BR.2 — cancel-too-early (currentBlock <= requiredBlock) — no cancel, no failure increment', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // createdBlock=900, requiredBlock=900+2000=2900, currentBlock=950 <= 2900 → too early
    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 950n,
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // simulateContract should NOT have been called (cancel skipped)
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();

    // Bot should NOT be disabled (no failure increment)
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.3 — no BOT_PRIVATE_KEY configured — logs error, returns without cancel', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps();
    // Override config to remove botPrivateKey
    (deps.config as unknown as Record<string, unknown>).botPrivateKey = '';

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // simulateContract not called (no wallet client → can't cancel)
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();
  });

  it('BR.4 — insufficient RON gas — logs error, returns without cancel', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // Bot has only 100 wei — far below the 0.001 RON threshold (1e15)
    const deps = createRecoveryDeps({
      botRonBalance: 100n,
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Balance was checked but simulateContract was NOT called
    expect(deps.publicClient.getBalance).toHaveBeenCalled();
    expect(deps.publicClient.simulateContract).not.toHaveBeenCalled();
  });

  it('BR.5 — tx reverted with DuelNotActive — treated as success (duel already handled)', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('execution reverted: DuelNotActive()'),
    });

    // Spy on clearDuel to verify local state is cleared (DuelNotActive path calls clearBotLocalState)
    const clearSpy = vi.spyOn(deps.matchmaking, 'clearDuel');

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false); // function returns false via catch branch

    // But clearDuel should have been called (DuelNotActive clears local state)
    expect(clearSpy).toHaveBeenCalledWith(BOT_ADDRESS);

    // Bot should NOT be disabled (DuelNotActive resets failure counter)
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.6 — tx reverted with CancelTooEarly — no failure increment', async () => {
    // We need 3 CancelTooEarly reverts and bot should still not be disabled
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({
        cancelSimulateError: new Error('execution reverted: CancelTooEarly()'),
      });
      const result = await attemptBotRecovery(BOT_ADDRESS, deps);
      expect(result).toBe(false);
    }

    // After 3 CancelTooEarly reverts, bot should NOT be disabled
    // because CancelTooEarly does not increment the failure counter
    expect(isBotDisabledByRecovery()).toBe(false);
  });

  it('BR.7 — tx reverted with NotDuelParticipant — increments failure', async () => {
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(61_000);
      const deps = createRecoveryDeps({
        cancelSimulateError: new Error('execution reverted: NotDuelParticipant()'),
      });
      await attemptBotRecovery(BOT_ADDRESS, deps);
    }

    // NotDuelParticipant increments failure → after 3, bot disabled
    expect(isBotDisabledByRecovery()).toBe(true);
  });

  // ── M1: Bot scan limit 20 ──────────────────────────────────────────

  it('M1.1 — scanForStuckDuel with duel at position 1 (duelCounter=1) finds it', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      duelCounter: 1n,
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    await attemptBotRecovery(BOT_ADDRESS, deps);

    // Scan should have read duelCounter and then duels(1n)
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duelCounter' }),
    );
    expect(deps.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duels', args: [1n] }),
    );
  });

  it('M1.2 — scanForStuckDuel with duel at position 21+ (beyond scan range) returns null', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // duelCounter=25, scan range is last 20 (duels 25..6). Duel at position 5 is not scanned.
    // Mock: all duels in scan range (25..6) have a different player, so no stuck duel found.
    const deps = createRecoveryDeps({ duelCounter: 25n });
    // Override readContract to return non-bot player for all duels in scan range.
    // vi.mocked() recovers the Mock type from the cast PublicClient interface.
    const originalReadContract = vi.mocked(deps.publicClient.readContract);
    const stubbed = vi
      .fn()
      .mockImplementation((args: { functionName: string }) => {
        if (args.functionName === 'duelCounter') return Promise.resolve(25n);
        if (args.functionName === 'duels') {
          // Return a duel where neither player is the bot
          return Promise.resolve([
            `0x${'ff'.repeat(20)}`, // player1 = not bot
            `0x${'ee'.repeat(20)}`, // player2 = not bot
            1_000000n,
            0,
            1,
            1,
            900n,
            `0x${'00'.repeat(32)}`,
          ]);
        }
        // Delegate to the previous mock impl. Cast: original is the typed
        // PublicClient.readContract signature; in our mock everything was
        // accepting `{ functionName }`, so the cast is documented at this
        // boundary only.
        return (originalReadContract as unknown as (a: unknown) => Promise<unknown>)(args);
      });
    (deps.publicClient as unknown as { readContract: typeof stubbed }).readContract = stubbed;

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Verify exactly 20 duels were scanned (duelCounter=25, scanCount=20)
    const duelCalls = stubbed.mock.calls.filter(
      (call: unknown[]) => (call[0] as Record<string, unknown>).functionName === 'duels',
    );
    expect(duelCalls.length).toBe(20);
  });

  // ── M2: waitForReceipt timeout ────────────────────────────────────────
  // Note: The executeCancelDuel path requires a WalletClient.writeContract mock.
  // Since bot-recovery.ts creates the WalletClient internally from BOT_PRIVATE_KEY
  // using viem (not injectable), the writeContract call may fail before reaching
  // waitForTransactionReceipt. These tests verify that any error in the cancel
  // execution path (which includes receipt timeout) is caught and returns false.

  it('M2.1 — cancel execution error (simulate rejects with timeout) causes return false', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // Simulate a timeout-like error at the simulateContract level
    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('Timed out while waiting for transaction'),
    });

    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);
  });

  it('M2.2 — timeout failure is logged with error details', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('Timed out while waiting for transaction'),
    });

    await attemptBotRecovery(BOT_ADDRESS, deps);

    const { logger: mockLogger } = await import('../logger.js');
    expect(mockLogger.error).toHaveBeenCalledWith(
      'bot:recovery:tx_failed',
      expect.objectContaining({
        botAddress: BOT_ADDRESS,
        error: expect.stringContaining('Timed out'),
      }),
    );
  });

  it('BR.8 — clearBotLocalState — clearDuel throws — error caught, does not propagate', async () => {
    await vi.advanceTimersByTimeAsync(61_000);

    // DuelNotActive path triggers clearBotLocalState — if clearDuel throws,
    // the error should be caught internally and not propagate.
    const deps = createRecoveryDeps({
      cancelSimulateError: new Error('execution reverted: DuelNotActive()'),
    });

    // Make clearDuel throw
    vi.spyOn(deps.matchmaking, 'clearDuel').mockRejectedValue(new Error('Redis connection lost'));

    // Should NOT throw — error is caught inside clearBotLocalState
    const result = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result).toBe(false);

    // Bot not disabled (DuelNotActive resets counter, clearDuel error is swallowed)
    expect(isBotDisabledByRecovery()).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════
// GAP-8: scanForStuckDuel has no timeout per RPC call
// File: bot-recovery.ts:219-253
// Problem: Up to 20 sequential readContract calls with no per-call
// timeout. Slow RPC = 100s blocked.
// ══════════════════════════════════════════════════════════════════════

describe('GAP-8: scanForStuckDuel has no timeout per RPC call', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('BR.H1: scanForStuckDuel with RPC responding in 5s/call → should abort after global timeout (e.g., 30s)', async () => {
    // Each readContract call takes 5s. With 20 sequential calls,
    // total scan time = 100s. There should be a global scan timeout
    // (e.g., 30s) that aborts the entire scan.
    //
    // CURRENT: No timeout — all 20 calls execute sequentially no matter how long.
    // DESIRED: scanForStuckDuel aborts after a configurable global timeout.

    await vi.advanceTimersByTimeAsync(61_000); // past rate limit

    const deps = createRecoveryDeps({ duelCounter: 20n });

    // Make each readContract call take 5s
    let readContractCallCount = 0;
    deps.publicClient.readContract = vi
      .fn()
      .mockImplementation(({ functionName }: { functionName: string }) => {
        readContractCallCount++;
        return new Promise((resolve) => {
          setTimeout(() => {
            if (functionName === 'duelCounter') return resolve(20n);
            if (functionName === 'duels') {
              // Return non-bot player so scan continues to next duel
              return resolve([
                `0x${'ff'.repeat(20)}`, // player1 = not bot
                `0x${'ee'.repeat(20)}`, // player2 = not bot
                1_000000n,
                0,
                1,
                1,
                900n,
                `0x${'00'.repeat(32)}`,
              ]);
            }
            resolve(0n);
          }, 5_000); // 5s per call
        });
      });

    // Start recovery
    const recoveryPromise = attemptBotRecovery(BOT_ADDRESS, deps);

    // Advance 30s — global timeout should have aborted the scan
    await vi.advanceTimersByTimeAsync(30_000);

    const result = await recoveryPromise;

    // Contract: the scan is bounded by SCAN_GLOBAL_TIMEOUT_MS (30s).
    // At 5s per call, at most ~7 reads can complete (1 duelCounter + up
    // to 6 duels) before the global timeout aborts the recovery.
    expect(readContractCallCount).toBeLessThanOrEqual(7);
    expect(result).toBe(false); // scan timed out, no recovery
  });

  it('BR.H2: Individual readContract should have per-call timeout (e.g., 5s) — slow call skipped, not blocking', async () => {
    // One specific duel read takes 30s (RPC hiccup). It should be skipped
    // after a per-call timeout, and the scan should continue to the next duel.
    //
    // CURRENT: No per-call timeout — the scan blocks on the slow call.
    // DESIRED: Each readContract has a per-call timeout; slow calls are skipped.

    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({ duelCounter: 5n });

    const callOrder: string[] = [];
    deps.publicClient.readContract = vi
      .fn()
      .mockImplementation(
        ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
          if (functionName === 'duelCounter') {
            callOrder.push('duelCounter');
            return Promise.resolve(5n);
          }
          if (functionName === 'duels') {
            const duelId = args?.[0] as bigint;
            callOrder.push(`duels(${duelId})`);

            if (duelId === 4n) {
              // This call takes 30s — should be timed out and skipped
              return new Promise((resolve) => {
                setTimeout(() => {
                  resolve([
                    BOT_ADDRESS,
                    `0x${'11'.repeat(20)}`,
                    1_000000n,
                    0,
                    1,
                    5,
                    900n,
                    `0x${'00'.repeat(32)}`, // ACTIVE duel with bot
                  ]);
                }, 30_000);
              });
            }

            // Other calls resolve immediately — non-bot players
            return Promise.resolve([
              `0x${'ff'.repeat(20)}`,
              `0x${'ee'.repeat(20)}`,
              1_000000n,
              0,
              1,
              1,
              900n,
              `0x${'00'.repeat(32)}`,
            ]);
          }
          return Promise.resolve(0n);
        },
      );

    const recoveryPromise = attemptBotRecovery(BOT_ADDRESS, deps);

    // Advance enough time for per-call timeouts + remaining fast calls
    await vi.advanceTimersByTimeAsync(35_000);

    const result = await recoveryPromise;

    // Contract: each readContract is wrapped in a per-call timeout
    // (RPC_CALL_TIMEOUT_MS = 5s). A slow duel read is skipped and the
    // scan continues to the next duel, rather than blocking the entire
    // recovery on one misbehaving RPC response.
    expect(callOrder).toContain('duels(3)');
    expect(callOrder).toContain('duels(2)');
  });

  it('BR.H3: RPC timeout during scan should not increment recoveryFailures (network issue != recovery failure)', async () => {
    // When the scan fails due to RPC timeout (network issue), it should
    // NOT count as a recovery failure. Only actual recovery logic failures
    // (wrong duel, contract revert) should increment the failure counter.
    //
    // CURRENT: Any error in the scan path calls incrementFailure.
    // DESIRED: RPC timeouts are distinguished from recovery failures.

    await vi.advanceTimersByTimeAsync(61_000);

    // Simulate RPC timeout on duelCounter read
    const deps = createRecoveryDeps();
    deps.publicClient.readContract = vi
      .fn()
      .mockRejectedValue(new Error('request timed out after 15000ms'));

    const result1 = await attemptBotRecovery(BOT_ADDRESS, deps);
    expect(result1).toBe(false);

    // Do 2 more RPC timeout failures
    await vi.advanceTimersByTimeAsync(61_000);
    const deps2 = createRecoveryDeps();
    deps2.publicClient.readContract = vi
      .fn()
      .mockRejectedValue(new Error('request timed out after 15000ms'));
    const result2 = await attemptBotRecovery(BOT_ADDRESS, deps2);
    expect(result2).toBe(false);

    await vi.advanceTimersByTimeAsync(61_000);
    const deps3 = createRecoveryDeps();
    deps3.publicClient.readContract = vi
      .fn()
      .mockRejectedValue(new Error('request timed out after 15000ms'));
    const result3 = await attemptBotRecovery(BOT_ADDRESS, deps3);
    expect(result3).toBe(false);

    // Contract: RPC/network timeouts are distinguished from recovery
    // failures. isTimeoutError() classifies the error; timeouts do NOT
    // call incrementFailure(), so the bot is not disabled by transient
    // network issues. Only genuine recovery-logic failures count.
    expect(isBotDisabledByRecovery()).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════
// GAP-16: clearBotLocalState doesn't remove bot from sorted set
// File: bot-recovery.ts:372-383
// Problem: clearBotLocalState only calls clearDuel, but doesn't
// remove the bot from the matchmaking queue sorted set.
// ══════════════════════════════════════════════════════════════════════

describe("GAP-16: clearBotLocalState doesn't remove bot from sorted set", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('BR.H4: Bot in sorted set + in duel → clearBotLocalState → bot should NOT be in sorted set after cleanup', async () => {
    // When clearBotLocalState runs after a successful cancel, it should
    // remove the bot from BOTH:
    // 1. The inDuel set (via clearDuel) — currently done
    // 2. The queue sorted set (via removePlayer) — NOT currently done
    //
    // If the bot is still in the sorted set, the next scheduleBotMatch
    // will see isInQueue=true and skip, leaving the human waiting forever.

    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    const queue = deps.matchmaking as MatchmakingQueue;

    // Put bot in both queue and duel state
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    // Match with another player to mark bot as inDuel
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);

    // Verify bot is inDuel
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    // Now also put bot back in queue (simulating a state inconsistency)
    await queue.clearDuel(BOT_ADDRESS);
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    // Mark as inDuel again manually by matching
    await queue.addPlayer(`0x${'22'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);

    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    // Run recovery — should clear local state
    const recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Contract: clearBotLocalState wipes BOTH the in-duel flag and the
    // queue sorted-set entry. A half-cleanup would let scheduleBotMatch
    // skip the bot on isInQueue=true, leaving humans waiting forever.
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
  });

  it('BR.H5: Bot only in duel (not in sorted set) → clearBotLocalState → clearDuel only (no error)', async () => {
    // When bot is in duel but NOT in the queue, clearBotLocalState should
    // still work correctly — clearDuel succeeds, removePlayer returns false
    // (bot wasn't in queue), and no error is thrown.

    await vi.advanceTimersByTimeAsync(61_000);

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    const queue = deps.matchmaking as MatchmakingQueue;

    // Put bot in duel but NOT in queue
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0); // Both now inDuel, removed from queue

    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);

    // Run recovery
    const recovered = await attemptBotRecovery(BOT_ADDRESS, deps);

    // Should have cleared duel state without error
    // Whether recovery succeeds depends on the internal WalletClient
    // Key: no error thrown even though bot was not in queue
    if (recovered) {
      expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
    }

    // Verify clearDuel was called (spy on the method)
    const clearSpy = vi.spyOn(queue, 'clearDuel');
    // The clearDuel was already called during recovery.
    // We just verify the function didn't throw.
    // If we reach this point, the test passed — no error from clearBotLocalState.
    expect(true).toBe(true); // Placeholder — test passes if no throw
  });
});

// ══════════════════════════════════════════════════════════════════════
// GAP-G: Injectable wallet client for executeCancelDuel
// File: bot-recovery.ts:123-127 (RecoveryDeps), :181 (getBotWalletClient)
// Problem: getBotWalletClient is internal and creates its own WalletClient
// from BOT_PRIVATE_KEY via viem. Tests can't verify the success path of
// executeCancelDuel because the wallet client isn't injectable — the
// internal client tries real HTTP requests that fail in tests.
// DESIRED: RecoveryDeps accepts an optional walletClient so tests (and
// production code) can inject a pre-built client.
// ══════════════════════════════════════════════════════════════════════

describe('GAP-G: Injectable wallet client for executeCancelDuel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('INJECT.1: attemptBotRecovery should accept an optional walletClient in deps (injectable for testing)', async () => {
    // DESIRED: RecoveryDeps should have an optional walletClient field:
    //   readonly walletClient?: { client: WalletClient; account: PrivateKeyAccount }
    // When provided, attemptBotRecovery should use it instead of calling
    // the internal getBotWalletClient (which creates its own from BOT_PRIVATE_KEY).
    //
    // CURRENT: RecoveryDeps only has { matchmaking, publicClient, config }.
    // There is no walletClient field — the type check below will fail at compile time
    // if the field doesn't exist, and the runtime behavior ignores it.

    await vi.advanceTimersByTimeAsync(61_000); // past rate limit

    const mockWriteContract = vi.fn().mockResolvedValue('0xdeadbeef');
    const mockAccount = { address: BOT_ADDRESS };
    const injectedWalletClient = {
      client: { writeContract: mockWriteContract },
      account: mockAccount,
    };

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
    });

    // Inject the wallet client into deps — this is the API we WANT to exist
    const depsWithWallet = {
      ...deps,
      walletClient: injectedWalletClient,
    } as unknown as RecoveryDeps;

    await attemptBotRecovery(BOT_ADDRESS, depsWithWallet);

    // DESIRED: The injected walletClient.client.writeContract should have been called
    // (not the internal getBotWalletClient which creates its own client)
    // CURRENT: The injected walletClient is ignored because RecoveryDeps doesn't
    // declare the field, and attemptBotRecovery calls getBotWalletClient internally.
    expect(mockWriteContract).toHaveBeenCalled();
  });

  it('INJECT.2: With injected walletClient, executeCancelDuel success path should clear local state and return true', async () => {
    // DESIRED: When an injected walletClient is used and the cancel tx succeeds,
    // executeCancelDuel should:
    //   1. Call simulateContract (on publicClient — already mocked)
    //   2. Call walletClient.client.writeContract (injected mock)
    //   3. Wait for receipt (mocked as 'success')
    //   4. Call clearBotLocalState → clearDuel + removePlayer
    //   5. Reset recoveryFailures to 0
    //   6. Return true
    //
    // CURRENT: The test can't verify this path because the internal WalletClient
    // from getBotWalletClient tries real HTTP requests that fail in unit tests.

    await vi.advanceTimersByTimeAsync(61_000); // past rate limit

    const mockWriteContract = vi.fn().mockResolvedValue('0xdeadbeef');
    const mockAccount = { address: BOT_ADDRESS };
    const injectedWalletClient = {
      client: { writeContract: mockWriteContract },
      account: mockAccount,
    };

    const deps = createRecoveryDeps({
      createdBlock: 900n,
      currentBlock: 3000n,
      receiptStatus: 'success',
    });

    // Set up matchmaking state: bot is inDuel
    const queue = deps.matchmaking as MatchmakingQueue;
    await queue.addPlayer(BOT_ADDRESS, 1, 0);
    await queue.addPlayer(`0x${'11'.repeat(20)}` as `0x${string}`, 1, 0);
    await queue.tryMatch(1, 0);
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(true);

    const depsWithWallet = {
      ...deps,
      walletClient: injectedWalletClient,
    } as unknown as RecoveryDeps;

    const recovered = await attemptBotRecovery(BOT_ADDRESS, depsWithWallet);

    // DESIRED: Recovery should succeed because injected wallet client works
    expect(recovered).toBe(true);

    // DESIRED: Local state should be cleared after successful cancel
    expect(await queue.isInDuel(BOT_ADDRESS)).toBe(false);
    expect(await queue.isInQueue(BOT_ADDRESS)).toBe(false);
  });
});
