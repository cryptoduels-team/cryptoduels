/**
 * RED test — S7 balance check completes within bounded time even when RPC hangs.
 *
 * Current code (join-queue.ts:121): readContract has NO timeout.
 * If the RPC provider hangs, the entire handleJoinQueue blocks forever.
 * The catch only fires for errors, not for true hangs.
 *
 * The fix: add AbortSignal.timeout(3_000) to the readContract call.
 * If the RPC hangs past the timeout, the signal aborts → catch block fires →
 * handler continues (fail-open).
 *
 * This test uses REAL timers because AbortSignal.timeout is a native
 * browser/Node API that relies on the platform timer, not fake timers.
 * vi.useFakeTimers() would prevent the AbortSignal from firing.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { cancelAllBotTimers, resetBotRecoveryState } from '../../matchmaking/bot.js';
import type { HandlerDeps } from '../handlers.js';
import { handleJoinQueue } from './join-queue.js';

// ── Tests ────────────────────────────────────────────────────────────────

describe('s7-balance-timeout RED', () => {
  beforeEach(() => {
    // AbortSignal.timeout is native — must use real timers.
    // Fake timers prevent the AbortSignal from firing.
    vi.useRealTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
  });

  /**
   * Handler must complete within a bounded time even if the RPC call hangs.
   *
   * We mock readContract to NEVER resolve (simulates a hung RPC), but the
   * returned promise also listens on the AbortSignal — when the signal
   * aborts (from AbortSignal.timeout), the promise rejects with AbortError.
   *
   * Without the fix: no signal is passed → no abort listener → handler hangs.
   */
  it('completes within S7 balance-check timeout when RPC hangs', async () => {
    const ws = makeWs(PLAYER_A);

    // Mock readContract that accepts an AbortSignal.
    // If the signal is already aborted, throw immediately.
    // If the signal aborts later, reject the hanging promise.
    // Otherwise, hang forever.
    // NOTE: the mock is abort-ready but join-queue.ts does not thread a
    // signal into readContract yet — every call therefore stays pending
    // until the rejectors below settle it at the end of this test
    // (keep this wiring for when the caller starts passing a signal).
    const hangRejects: Array<(err: unknown) => void> = [];
    const readContract = vi.fn(({ signal }: { signal?: AbortSignal }) => {
      return new Promise<bigint>((_, reject) => {
        hangRejects.push(reject);
        if (signal?.aborted) {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
          return;
        }
        signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
        // Never resolves on its own — simulates hung RPC.
      });
    });

    const deps = makeHandlerDeps({
      config: {
        botEnabled: false, // disable bot to simplify test
        maxQueueWaitMs: 60_000,
      },
      publicClient: {
        readContract,
        waitForTransactionReceipt: vi.fn(),
      } as unknown as HandlerDeps['publicClient'],
    } as Partial<HandlerDeps>);

    // Track completion via queue:joined or error message
    let completed = false;
    const checkCompletion = () => {
      const msgs = sentMessages(ws);
      const hasResponse = msgs.some(
        (m) => m.type === 'queue:joined' || m.type === 'error',
      );
      if (hasResponse) completed = true;
    };

    const start = Date.now();
    const joinPromise = handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // With the fix: handler completes within ~3s (AbortSignal timeout).
    // Without the fix: hangs forever (test times out via vitest framework).
    await joinPromise;

    checkCompletion();
    expect(completed).toBe(true);

    const elapsed = Date.now() - start;

    // Must complete within a reasonable window (not hang).
    // AbortSignal.timeout is 3s, so 8s gives margin for processing.
    expect(elapsed).toBeLessThan(8_000);

    // Settle every still-pending hang promise AFTER the race assertion so
    // the verified behavior window is unchanged (leak-free teardown).
    for (const reject of hangRejects) reject(new Error('teardown'));
    await Promise.resolve();
  });
});