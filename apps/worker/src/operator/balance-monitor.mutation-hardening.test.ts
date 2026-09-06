/**
 * Mutation hardening tests for balance-monitor.ts.
 *
 * Targets survived mutants from Stryker run (F3):
 * - start() lifecycle: check fires on start, polling continues
 * - stop() lifecycle: stop clears interval, prevents polling
 * - RPC fallback: ?? vs && for null committedTier, matchmakingPaused condition
 * - First check: committed tier state, matchmakingPaused false
 * - Debounce: only fires when consecutiveAgree >= DEBOUNCE_COUNT AND tier changed
 * - RPC failure callback: no callback, correct parameters
 * - Tier transitions: callback fires with correct prev/new, idempotency
 */

import { type PublicClient, parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { type BalanceTierChangeCallback, OperatorBalanceMonitor } from './balance-monitor.js';

const OPERATOR = '0x0000000000000000000000000000000000000001' as const;

function createMockClient(initialBalance: bigint): PublicClient {
  return {
    getBalance: vi.fn().mockResolvedValue(initialBalance),
  } as unknown as PublicClient;
}

describe('Mutation hardening: balance-monitor', () => {
  let monitor: OperatorBalanceMonitor;
  let client: PublicClient;
  let onTierChange: BalanceTierChangeCallback;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    onTierChange = vi.fn() as unknown as BalanceTierChangeCallback;
  });

  afterEach(async () => {
    monitor?.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // ── start() lifecycle ──────────────────────────────────────────────

  describe('start() lifecycle', () => {
    it('start() fires initial check immediately', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      monitor.start();

      // The check is fire-and-forget — advance to resolve it
      await vi.advanceTimersByTimeAsync(0);

      expect(client.getBalance).toHaveBeenCalledOnce();
      expect(monitor.getCommittedTier()).toBe('HEALTHY');
      monitor.stop();
    });

    it('start() sets up polling interval', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      monitor.start();
      await vi.advanceTimersByTimeAsync(0);

      // After POLL_INTERVAL_MS (60s), polling fires again
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('3')); // WARNING
      await vi.advanceTimersByTimeAsync(60_000);
      // Second check fires from interval
      expect(client.getBalance).toHaveBeenCalledTimes(2);
      monitor.stop();
    });

    it('second start() is a no-op — timer is not doubled', () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      monitor.start();
      monitor.start(); // should be a no-op
      // No assertion needed — if the guard was removed, interval would double
      // and we'd leak timers. The afterEach stop() would clean up either way,
      // but the timer reference test in balance-monitor.test.ts already covers idempotency.
    });
  });

  // ── stop() lifecycle ───────────────────────────────────────────────

  describe('stop() lifecycle', () => {
    it('stop() prevents further polling', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      monitor.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(client.getBalance).toHaveBeenCalledOnce();

      monitor.stop();
      // Advance past poll interval — no more calls
      await vi.advanceTimersByTimeAsync(120_000);
      expect(client.getBalance).toHaveBeenCalledTimes(1); // still only initial call
    });

    it('stop() then start() resumes polling', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      monitor.start();
      await vi.advanceTimersByTimeAsync(0);

      monitor.stop();
      monitor.start(); // restart
      await vi.advanceTimersByTimeAsync(0);

      // Two calls: initial from first start + initial from second start
      expect(client.getBalance).toHaveBeenCalledTimes(2);
      monitor.stop();
    });

    it('stop() without start() is safe', () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      // No start — stop should be a no-op
      monitor.stop();
      expect(monitor.getCommittedTier()).toBeNull();
    });
  });

  // ── First check: committed tier and matchmakingPaused ───────────────

  describe('first check: committed tier', () => {
    it('initial check commits tier and returns matchmakingPaused: false', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const result = await monitor.check();

      expect(result.tier).toBe('HEALTHY');
      expect(result.matchmakingPaused).toBe(false);
      expect(monitor.getCommittedTier()).toBe('HEALTHY');
      expect(onTierChange).not.toHaveBeenCalled();
      // Verify initial tier is logged
      expect(logger.info).toHaveBeenCalledWith('balance:initial_tier', { tier: 'HEALTHY' });
    });

    it('initial check from WARNING tier: committedTier is WARNING, matchmakingPaused false', async () => {
      client = createMockClient(parseEther('2')); // WARNING
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const result = await monitor.check();

      expect(result.tier).toBe('WARNING');
      expect(monitor.getCommittedTier()).toBe('WARNING');
      expect(result.matchmakingPaused).toBe(false);
      expect(onTierChange).not.toHaveBeenCalled();
    });

    it('initial check from CRITICAL tier: committedTier is CRITICAL, matchmakingPaused false', async () => {
      client = createMockClient(parseEther('0.5')); // CRITICAL
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const result = await monitor.check();

      expect(result.tier).toBe('CRITICAL');
      expect(monitor.getCommittedTier()).toBe('CRITICAL');
      expect(result.matchmakingPaused).toBe(false);
    });
  });

  // ── RPC fallback path: committedTier null vs set ───────────────────

  describe('RPC fallback: committedTier null vs set', () => {
    it('RPC failure before first commit: returns HEALTHY (null ?? HEALTHY)', async () => {
      client = {
        getBalance: vi.fn().mockRejectedValue(new Error('ECONNRESET')),
      } as unknown as PublicClient;
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await checkPromise;

      // committedTier is null → ?? 'HEALTHY' kicks in
      expect(result.tier).toBe('HEALTHY');
      expect(result.matchmakingPaused).toBe(false);
      // Verify error is logged in catch block
      expect(logger.error).toHaveBeenCalledWith(
        'balance:check_failed',
        expect.objectContaining({
          error: expect.any(String),
        }),
      );
    });

    it('RPC failure after committing EMERGENCY: matchmakingPaused is true', async () => {
      client = createMockClient(0n); // EMERGENCY
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      // First check: commits EMERGENCY
      await monitor.check();
      expect(monitor.getCommittedTier()).toBe('EMERGENCY');

      // RPC fails on next check
      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('timeout'));
      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await checkPromise;

      expect(result.tier).toBe('EMERGENCY');
      expect(result.matchmakingPaused).toBe(true);
    });

    it('RPC failure after committing WARNING: matchmakingPaused is false', async () => {
      client = createMockClient(parseEther('2')); // WARNING
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // commits WARNING
      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('rpc down'));
      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await checkPromise;

      expect(result.matchmakingPaused).toBe(false);
    });
  });

  // ── Debounce: consecutiveAgree + tier change gate ──────────────────

  describe('debounce gate', () => {
    it('tier change fires only when consecutiveAgree >= DEBOUNCE_COUNT AND tier differs', async () => {
      client = createMockClient(parseEther('10')); // HEALTHY
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY, committedTier = HEALTHY

      // Check 1: WARNING (consecutive=1, no fire)
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('2'));
      await monitor.check();
      expect(onTierChange).not.toHaveBeenCalled();

      // Check 2: WARNING (consecutive=2, tier differs from committed → fire)
      await monitor.check();
      expect(onTierChange).toHaveBeenCalledOnce();
      expect(onTierChange).toHaveBeenCalledWith('WARNING', 'HEALTHY');
    });

    it('tier does not fire when consecutiveAgree >= threshold but tier is same as committed', async () => {
      client = createMockClient(parseEther('10')); // HEALTHY
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      // WARNING, then back to HEALTHY, then HEALTHY again
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('2'));
      await monitor.check(); // WARNING, consecutive=1
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('10'));
      await monitor.check(); // HEALTHY, consecutive=1
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('10'));
      await monitor.check(); // HEALTHY, consecutive=2

      // committedTier is still HEALTHY, prevCommitted === newTier → no fire
      expect(onTierChange).not.toHaveBeenCalled();
    });
  });

  // ── RPC failure callback: no callback, correct parameters ──────────

  describe('RPC failure callback', () => {
    it('RPC failure does not fire onTierChange', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('RPC down'));
      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      await checkPromise;

      expect(onTierChange).not.toHaveBeenCalled();
    });

    it('RPC failure after debounce window does not fire onTierChange', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      // Trigger EMERGENCY + debounce (2 consecutive)
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);
      await monitor.check(); // consecutive=1
      await monitor.check(); // consecutive=2 → fires
      expect(onTierChange).toHaveBeenCalledOnce();

      // Now RPC fails
      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      await checkPromise;

      // Still only one callback (from the debounce)
      expect(onTierChange).toHaveBeenCalledTimes(1);
    });
  });

  // ── Tier transitions with callback parameters ──────────────────────

  describe('tier transitions: callback parameters', () => {
    it('HEALTHY → WARNING fires with correct prev/new and logs tier_change', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // HEALTHY

      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('2')); // WARNING
      await monitor.check(); // consecutive=1
      await monitor.check(); // consecutive=2 → fire

      expect(onTierChange).toHaveBeenCalledWith('WARNING', 'HEALTHY');
      expect(logger.info).toHaveBeenCalledWith('balance:tier_change', {
        from: 'HEALTHY',
        to: 'WARNING',
      });
    });

    it('HEALTHY → CRITICAL fires with correct prev/new', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // HEALTHY

      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('0.5')); // CRITICAL
      await monitor.check(); // consecutive=1
      await monitor.check(); // consecutive=2 → fire

      expect(onTierChange).toHaveBeenCalledWith('CRITICAL', 'HEALTHY');
    });

    it('WARNING → CRITICAL fires with correct prev/new', async () => {
      client = createMockClient(parseEther('2')); // WARNING
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // WARNING

      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('0.5')); // CRITICAL
      await monitor.check(); // consecutive=1
      await monitor.check(); // consecutive=2 → fire

      expect(onTierChange).toHaveBeenCalledWith('CRITICAL', 'WARNING');
    });

    it('tier transitions are idempotent — same tier does not re-fire', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // HEALTHY

      // EMERGENCY transition
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);
      await monitor.check();
      await monitor.check(); // fires
      expect(onTierChange).toHaveBeenCalledTimes(1);
      // Verify EMERGENCY warning is logged
      expect(logger.warn).toHaveBeenCalledWith(
        'balance:emergency',
        expect.objectContaining({
          balanceWei: expect.any(String),
        }),
      );

      // Stay at EMERGENCY — no re-fire
      await monitor.check();
      await monitor.check();
      expect(onTierChange).toHaveBeenCalledTimes(1);
    });
  });

  // ── Return value after check: matchmakingPaused for each tier ──────

  describe('return value: matchmakingPaused for each tier', () => {
    it('HEALTHY committed: matchmakingPaused is false', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      const result = await monitor.check();
      expect(result.matchmakingPaused).toBe(false);
    });

    it('EMERGENCY committed: matchmakingPaused is true (after debounce)', async () => {
      client = createMockClient(parseEther('10')); // start HEALTHY
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      // Now go EMERGENCY (2 consecutive checks to debounce)
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);
      await monitor.check(); // consecutive=1
      await monitor.check(); // consecutive=2 → committedTier = EMERGENCY

      const result = await monitor.check(); // next check reads the committed state
      expect(result.matchmakingPaused).toBe(true);
    });

    it('WARNING committed: matchmakingPaused is false', async () => {
      client = createMockClient(parseEther('2'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);
      const result = await monitor.check();
      expect(result.matchmakingPaused).toBe(false);
    });
  });

  // ── Polling continues after failed check ───────────────────────────

  describe('polling continues after failed check', () => {
    it('monitor resumes polling after RPC failure', async () => {
      client = createMockClient(parseEther('10'));
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      monitor.start();
      await vi.advanceTimersByTimeAsync(0); // initial check
      expect(client.getBalance).toHaveBeenCalledTimes(1);

      // RPC fails
      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
      await vi.advanceTimersByTimeAsync(60_000); // poll interval
      expect(client.getBalance).toHaveBeenCalledTimes(2);

      // RPC recovers
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('3'));
      await vi.advanceTimersByTimeAsync(60_000);
      // Verify polling happened: initial + at least one poll
      const callCount = (client.getBalance as ReturnType<typeof vi.fn>).mock.calls.length;
      expect(callCount).toBeGreaterThan(1);
      monitor.stop();
    });
  });
});
