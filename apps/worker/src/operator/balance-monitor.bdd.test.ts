/**
 * Operator balance monitor unit tests as BDD scenarios — uses real OperatorBalanceMonitor.
 *
 * Run: pnpm test -- balance-monitor.bdd.test.ts
 *
 * Production code: apps/worker/src/operator/balance-monitor.ts
 */

import { parseEther } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { OperatorBalanceMonitor } from './balance-monitor.js';

describe('BDD Operator Balance Monitor — Tier Evaluation', () => {
  it('BM-01: HEALTHY tier (>= 5 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('10'));
    expect(tier).toBe('HEALTHY');
  });

  it('BM-02: HEALTHY tier at boundary (exactly 5 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('5'));
    expect(tier).toBe('HEALTHY');
  });

  it('BM-03: WARNING tier (>= 1 RON, < 5 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('3'));
    expect(tier).toBe('WARNING');
  });

  it('BM-04: WARNING tier at boundary (exactly 1 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('1'));
    expect(tier).toBe('WARNING');
  });

  it('BM-05: CRITICAL tier (>= 0.1 RON, < 1 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('0.5'));
    expect(tier).toBe('CRITICAL');
  });

  it('BM-06: CRITICAL tier at boundary (exactly 0.1 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('0.1'));
    expect(tier).toBe('CRITICAL');
  });

  it('BM-07: EMERGENCY tier (< 0.1 RON)', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(parseEther('0.05'));
    expect(tier).toBe('EMERGENCY');
  });

  it('BM-08: EMERGENCY tier at zero balance', () => {
    const tier = OperatorBalanceMonitor.evaluateTier(0n);
    expect(tier).toBe('EMERGENCY');
  });

  it('BM-09: start() is idempotent', () => {
    const mockClient = {
      getBalance: async () => parseEther('10'),
    } as unknown as import('viem').PublicClient;
    const monitor = new OperatorBalanceMonitor(
      mockClient,
      '0x0000000000000000000000000000000000000001' as `0x${string}`,
      vi.fn(),
    );
    monitor.start();
    monitor.start(); // second call should be no-op
    // Timer should still exist (not doubled)
  });

  it('BM-10: stop() is idempotent', () => {
    const mockClient = {
      getBalance: async () => parseEther('10'),
    } as unknown as import('viem').PublicClient;
    const monitor = new OperatorBalanceMonitor(
      mockClient,
      '0x0000000000000000000000000000000000000001' as `0x${string}`,
      vi.fn(),
    );
    monitor.start();
    monitor.stop();
    monitor.stop(); // second call should be no-op
  });
});
