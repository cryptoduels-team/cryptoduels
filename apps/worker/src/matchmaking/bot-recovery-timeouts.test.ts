/**
 * GAP-8: scanForStuckDuel has no timeout per RPC call.
 *
 * File: bot-recovery.ts:219-253
 * Problem: Up to 20 sequential readContract calls with no per-call
 * timeout. Slow RPC = 100s blocked.
 *
 * Tests BR.H1–BR.H3: global scan timeout, per-call timeout, and
 * RPC timeout not counted as a recovery failure.
 *
 * Part of the bot-recovery suite. See sibling files:
 *   bot-recovery-e2e.test.ts    — G6: happy-path + rate-limit + state reset
 *   bot-recovery-guards.test.ts — Gap 3: BR.1–BR.8, M1, M2 guards
 *   bot-recovery-state.test.ts  — GAP-16 + GAP-G: state cleanup + injectable wallet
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
  resetBotRecoveryState,
} from './bot-recovery.js';

// ── Local aliases ────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const createRecoveryDeps = makeRecoveryDeps;

// ── GAP-8: scanForStuckDuel has no timeout per RPC call ──────────────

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

    // The global abort settled the scan, but each 5s readContract mock timer
    // created before the abort is still scheduled. Run them out (20 potential
    // calls + margin) so no timer or promise is left pending at teardown.
    // The assertions above already ran — the verified behavior is unchanged.
    await vi.advanceTimersByTimeAsync(20 * 5_000 + 1_000);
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

    const _result = await recoveryPromise;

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
