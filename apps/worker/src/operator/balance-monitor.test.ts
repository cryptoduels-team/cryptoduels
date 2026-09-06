/**
 * OperatorBalanceMonitor tests.
 * Mocks publicClient.getBalance and checks the onTierChange callback.
 */

import type { BalanceTier } from '@cryptoduels/shared/src/types/watchdog.js';
import { type PublicClient, parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { OperatorBalanceMonitor } from './balance-monitor.js';

const OPERATOR = '0x0000000000000000000000000000000000000001' as const;

/** Create a mock PublicClient with controllable getBalance */
function createMockClient(balanceWei: bigint): PublicClient {
  return {
    getBalance: vi.fn().mockResolvedValue(balanceWei),
  } as unknown as PublicClient;
}

describe('OperatorBalanceMonitor', () => {
  let monitor: OperatorBalanceMonitor;
  let client: PublicClient;
  let onTierChange = vi.fn() as unknown as (
    newTier: BalanceTier,
    previousTier: BalanceTier,
  ) => void;

  beforeEach(() => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    monitor?.stop();
    vi.restoreAllMocks();
  });

  // ── evaluateTier static ────────────────────────────────────────────

  describe('evaluateTier', () => {
    it('BM.1: returns HEALTHY for balance >= 5 RON', () => {
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('5'))).toBe('HEALTHY');
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('100'))).toBe('HEALTHY');
    });

    it('BM.2: returns WARNING for 1 RON <= balance < 5 RON', () => {
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('1'))).toBe('WARNING');
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('4.999'))).toBe('WARNING');
    });

    it('BM.3: returns CRITICAL for 0.1 RON <= balance < 1 RON', () => {
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('0.1'))).toBe('CRITICAL');
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('0.5'))).toBe('CRITICAL');
    });

    it('BM.4: returns EMERGENCY for balance < 0.1 RON', () => {
      expect(OperatorBalanceMonitor.evaluateTier(parseEther('0.099'))).toBe('EMERGENCY');
      expect(OperatorBalanceMonitor.evaluateTier(0n)).toBe('EMERGENCY');
    });
  });

  // ── Initial check ─────────────────────────────────────────────────

  describe('first check (initial tier)', () => {
    it('BM.5: sets committed tier silently on first check — no callback', async () => {
      client = createMockClient(parseEther('10'));
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const result = await monitor.check();

      expect(result.tier).toBe('HEALTHY');
      expect(monitor.getCommittedTier()).toBe('HEALTHY');
      expect(onTierChange).not.toHaveBeenCalled();
    });

    it('BM.6: first check from EMERGENCY level does not fire callback', async () => {
      client = createMockClient(0n);
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      const result = await monitor.check();

      expect(result.tier).toBe('EMERGENCY');
      expect(monitor.getCommittedTier()).toBe('EMERGENCY');
      expect(onTierChange).not.toHaveBeenCalled(); // no callback on first check
    });
  });

  // ── Tier transitions (debounced) ──────────────────────────────────

  describe('tier transitions (debounced)', () => {
    it('BM.7: HEALTHY -> EMERGENCY fires callback after 2 checks', async () => {
      client = createMockClient(parseEther('10')); // HEALTHY
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      // First check: set initial tier = HEALTHY
      await monitor.check();
      expect(onTierChange).not.toHaveBeenCalled();

      // Mock RPC to return 0 RON (EMERGENCY)
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);

      // Second check: observes EMERGENCY, but consecutive = 1, no action yet
      await monitor.check();
      expect(onTierChange).not.toHaveBeenCalled();

      // Third check: consecutive = 2, matches DEBOUNCE_COUNT → fire
      await monitor.check();
      expect(onTierChange).toHaveBeenCalledOnce();
      expect(onTierChange).toHaveBeenCalledWith('EMERGENCY', 'HEALTHY');
    });

    it('BM.8: EMERGENCY -> HEALTHY fires callback after 2 checks (auto-resume)', async () => {
      client = createMockClient(0n); // EMERGENCY from start
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      // First check: set initial tier = EMERGENCY
      await monitor.check();
      expect(onTierChange).not.toHaveBeenCalled();

      // Mock RPC back to 10 RON (HEALTHY)
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('10'));

      // Second check: observes HEALTHY, consecutive = 1
      await monitor.check();
      expect(onTierChange).not.toHaveBeenCalled();

      // Third check: consecutive = 2 → fire
      await monitor.check();
      expect(onTierChange).toHaveBeenCalledOnce();
      expect(onTierChange).toHaveBeenCalledWith('HEALTHY', 'EMERGENCY');
    });

    it('BM.9: flapping around threshold does not fire unless debounced', async () => {
      client = createMockClient(parseEther('10')); // HEALTHY
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      // Flap: EMERGENCY, then HEALTHY, then EMERGENCY
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);
      await monitor.check(); // consecutive=1 EMERGENCY
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(parseEther('10'));
      await monitor.check(); // observed HEALTHY, consecutive resets to 1
      (client.getBalance as ReturnType<typeof vi.fn>).mockResolvedValue(0n);
      await monitor.check(); // observed EMERGENCY, consecutive resets to 1

      // Never committed EMERGENCY because debounce was never met
      expect(onTierChange).not.toHaveBeenCalled();
    });
  });

  // ── RPC failure ───────────────────────────────────────────────────

  describe('RPC failure', () => {
    it('BM.10: RPC failure returns last known state, no callback', async () => {
      vi.useFakeTimers();
      client = createMockClient(parseEther('10'));
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // initial: HEALTHY

      (client.getBalance as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('RPC down'));

      const checkPromise = monitor.check();
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await checkPromise;

      expect(result.tier).toBe('HEALTHY'); // keeps last known
      expect(onTierChange).not.toHaveBeenCalled();
      vi.useRealTimers();
    });
  });

  // ── Start/Stop lifecycle ──────────────────────────────────────────

  describe('start/stop lifecycle', () => {
    it('BM.11: start() is idempotent', () => {
      client = createMockClient(parseEther('10'));
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      monitor.start();
      const timer1 = (
        monitor as unknown as { timer: ReturnType<typeof setInterval> | null | undefined }
      ).timer;
      monitor.start(); // second call
      const timer2 = (
        monitor as unknown as { timer: ReturnType<typeof setInterval> | null | undefined }
      ).timer;

      expect(timer1).toBe(timer2); // same timer reference
    });

    it('BM.12: stop() is idempotent', async () => {
      client = createMockClient(parseEther('10'));
      onTierChange = vi.fn();
      monitor = new OperatorBalanceMonitor(client, OPERATOR, onTierChange);

      await monitor.check(); // run first check explicitly
      monitor.stop();
      monitor.stop(); // should not throw
      expect(monitor.getCommittedTier()).toBe('HEALTHY'); // first check ran and committed
    });
  });
});
