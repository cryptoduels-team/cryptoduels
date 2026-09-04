/**
 * RED tests for balance monitor resilience (F3 — G2).
 *
 * Tests describe DESIRED behavior: getBalance RPC retries and timeout.
 * Current code has NO retry/timeout on getBalance — these tests FAIL.
 */

import { parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperatorBalanceMonitor } from './balance-monitor.js';

const OPERATOR = '0x0000000000000000000000000000000000000001' as `0x${string}`;

function createFailingClient(errorMsg: string, failCount: number) {
  let callCount = 0;
  return {
    getBalance: vi.fn(async () => {
      callCount++;
      if (callCount <= failCount) throw new Error(errorMsg);
      return parseEther('10');
    }),
  } as unknown as import('viem').PublicClient;
}

function createSlowClient(delayMs: number, balanceWei: bigint) {
  return {
    getBalance: vi.fn(
      () =>
        new Promise<bigint>((resolve) => setTimeout(() => resolve(balanceWei), delayMs)),
    ),
  } as unknown as import('viem').PublicClient;
}

// ── Setup / Teardown ────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ═══════════════════════════════════════════════════════════════════
// C1. getBalance RPC fails → retries before propagating error
// ═══════════════════════════════════════════════════════════════════

describe('C1 — getBalance RPC retry', () => {
  it('retries on transient RPC failure before propagating', async () => {
    // Client fails 2 times, then succeeds on 3rd call
    const client = createFailingClient('ECONNRESET', 2);
    const monitor = new OperatorBalanceMonitor(client, OPERATOR, vi.fn());

    const checkPromise = monitor.check();
    await vi.advanceTimersByTimeAsync(10_000);
    await checkPromise;

    // GREEN: retry logic calls getBalance 3 times (2 failures + 1 success)
    expect(client.getBalance).toHaveBeenCalledTimes(3);
  });

  it('propagates typed error after exhausting max retries on persistent failure', async () => {
    // Client always fails (10 failures configured — exceeds any reasonable max)
    const client = createFailingClient('ECONNRESET', 10);
    const monitor = new OperatorBalanceMonitor(client, OPERATOR, vi.fn());

    const checkPromise = monitor.check();
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await checkPromise;

    // GREEN: code retries max times (3), then returns a status indicating failure
    expect(client.getBalance).toHaveBeenCalledTimes(3);
    // The status must indicate the check failed — operator Ron is 0
    expect(result.operatorRon).toBe(0n);
  });
});

// ═══════════════════════════════════════════════════════════════════
// C2. getBalance timeout → typed error, monitor survives
// ═══════════════════════════════════════════════════════════════════

describe('C2 — getBalance timeout survival', () => {
  it('resolves with error status when getBalance exceeds timeout', async () => {
    // Client hangs for 60s (exceeds reasonable timeout)
    const client = createSlowClient(60_000, parseEther('10'));
    const monitor = new OperatorBalanceMonitor(client, OPERATOR, vi.fn());

    // Advance past the timeout threshold (5s default for balance checks)
    const checkPromise = monitor.check();
    await vi.advanceTimersByTimeAsync(10_000);

    const result = await checkPromise;

    // GREEN: check resolves with a status indicating timeout (ok: false or tier-based)
    // Monitor must survive — return status, not throw
    expect(result).toHaveProperty('tier');
    expect(result).toHaveProperty('checkedAt');
    expect(result.operatorRon).toBe(0n);
  });

  it('multiple sequential getBalance failures do not crash the monitor', async () => {
    // Regression: each check resolves with status even when RPC fails.
    // This verifies the monitor survives repeated failures without corrupting state.
    const client = createFailingClient('timeout', 5);
    const monitor = new OperatorBalanceMonitor(client, OPERATOR, vi.fn());

    const checkPromises = [
      monitor.check(),
      monitor.check(),
      monitor.check(),
    ];
    await vi.advanceTimersByTimeAsync(10_000);
    const results = await Promise.all(checkPromises);

    // Monitor must return status objects on failure — no throws, no corruption
    expect(results).toHaveLength(3);
    results.forEach((r) => {
      expect(r).toHaveProperty('tier');
      expect(r).toHaveProperty('checkedAt');
    });

    // Tier counter integrity: all checks should return the same tier
    // (no corruption from concurrent failures)
    const tiers = results.map((r) => r.tier);
    expect(new Set(tiers).size).toBe(1);
  });
});
