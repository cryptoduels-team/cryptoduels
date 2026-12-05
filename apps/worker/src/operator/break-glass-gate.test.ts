/**
 * Break-glass gate tests (T0.2 / B7 repo-side).
 *
 * The runbook mandates an absolute minimum reserved for `emergencyCancel`,
 * SEPARATE from the duelsServable alert (which measures the fulfilment
 * runway). These tests pin: the pure predicate, its degenerate inputs, and
 * the monitor emitting exactly one crossing event per transition — in both
 * directions — with NO event at boot (a dry wallet at deploy time must not
 * fire a false "lost").
 */
import { parseEther } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { OperatorBalanceMonitor } from './balance-monitor.js';
import {
  BREAK_GLASS_LOST_ACTION,
  BREAK_GLASS_MIN_WEI,
  breakGlassAssured,
} from './break-glass-gate.js';

const OPERATOR = '0x0000000000000000000000000000000000000002' as const;

function createMockClient(balanceWei: bigint): any {
  return { getBalance: vi.fn().mockResolvedValue(balanceWei) };
}

describe('breakGlassAssured (pure)', () => {
  it('B7.1 — assures above the floor and denies below it', () => {
    expect(breakGlassAssured(BREAK_GLASS_MIN_WEI)).toBe(true);
    expect(breakGlassAssured(BREAK_GLASS_MIN_WEI - 1n)).toBe(false);
    expect(breakGlassAssured(parseEther('1'))).toBe(true);
  });

  it('B7.2 — degrades to NOT assured on a negative balance (safe direction)', () => {
    expect(breakGlassAssured(-parseEther('1'))).toBe(false);
  });

  it('B7.3 — accepts a custom floor (recalibration without code change)', () => {
    expect(breakGlassAssured(parseEther('0.05'), parseEther('0.04'))).toBe(true);
    expect(breakGlassAssured(parseEther('0.03'), parseEther('0.04'))).toBe(false);
  });

  it('B7.4 — the floor is the documented 0.1 RON', () => {
    expect(BREAK_GLASS_MIN_WEI).toBe(parseEther('0.1'));
  });
});

describe('OperatorBalanceMonitor break-glass crossing events', () => {
  /** Drive N consecutive checks through the monitor. */
  async function drive(
    monitor: OperatorBalanceMonitor,
    balances: bigint[],
    pauseMs = 0,
  ): Promise<void> {
    for (const b of balances) {
      const client = createMockClient(b);
      (monitor as unknown as { publicClient: any }).publicClient = client;
      await monitor.check();
      if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
    }
  }

  beforeEach(() => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('B7.5 — NO break-glass event at boot, even with a dry wallet', async () => {
    const monitor = new OperatorBalanceMonitor(createMockClient(0n), OPERATOR, vi.fn());
    await drive(monitor, [0n]);
    const lost = vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === BREAK_GLASS_LOST_ACTION);
    expect(lost).toHaveLength(0);
  });

  it('B7.6 — one `balance:break_glass_lost` the first time the balance crosses DOWN (debounced)', async () => {
    const monitor = new OperatorBalanceMonitor(
      createMockClient(parseEther('1')),
      OPERATOR,
      vi.fn(),
    );
    await drive(monitor, [parseEther('1'), parseEther('0.05'), parseEther('0.05')]);
    const lost = vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === BREAK_GLASS_LOST_ACTION);
    expect(lost).toHaveLength(1);
    expect(String((lost[0]![1] as Record<string, unknown>).balanceWei)).toBe(
      parseEther('0.05').toString(),
    );
  });

  it('B7.7 — repeated polls below the floor do NOT re-fire the alert', async () => {
    const monitor = new OperatorBalanceMonitor(
      createMockClient(parseEther('1')),
      OPERATOR,
      vi.fn(),
    );
    // Cross down once, then keep polling below the floor: only the FIRST
    // crossing may fire (an alert per poll is exactly what teaches people
    // to ignore alerts).
    await drive(monitor, [
      parseEther('1'),
      parseEther('0.05'),
      parseEther('0.04'),
      parseEther('0.03'),
    ]);
    const lost = vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === BREAK_GLASS_LOST_ACTION);
    expect(lost).toHaveLength(1);
  });

  it('B7.8 — regained capacity emits a distinct recovery action', async () => {
    // Same latch rule as B7.5: to FIRE «lost», before firing «regained»
    // the monitor must have latched assured=true once. Start HEALTHY, cross
    // DOWN, then cross UP — the full round-trip is the behavior that matters.
    const monitor = new OperatorBalanceMonitor(
      createMockClient(parseEther('1')),
      OPERATOR,
      vi.fn(),
    );
    await drive(monitor, [
      parseEther('1'),
      parseEther('0.02'),
      parseEther('0.02'),
      parseEther('0.5'),
    ]);
    const lost = vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === BREAK_GLASS_LOST_ACTION);
    const regained = vi
      .mocked(logger.info)
      .mock.calls.filter((c) => c[0] === 'balance:break_glass_regained');
    expect(lost).toHaveLength(1);
    expect(regained).toHaveLength(1);
  });

  it('B7.9 — the lost action is the string the Axiom spec consumes', () => {
    expect(BREAK_GLASS_LOST_ACTION).toBe('balance:break_glass_lost');
    expect(typeof BREAK_GLASS_LOST_ACTION === 'string').toBe(true);
  });
});
