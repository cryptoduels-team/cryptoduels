/**
 * Balance monitor — Given steps.
 *
 * Production code: apps/worker/src/operator/balance-monitor.ts
 *
 * Steps create a real OperatorBalanceMonitor with a mocked PublicClient
 * and wire it into this.state for When/Then assertions.
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { OperatorBalanceMonitor } from '../../../apps/worker/src/operator/balance-monitor.js';
import { parseEther } from 'viem';

/**
 * Given un balance monitor con operator balance = <balance> RON
 * Creates a real OperatorBalanceMonitor with a mock PublicClient
 * that returns the specified balance.
 */
Given(
  /un balance monitor con operator balance = (\S+) RON$/,
  function (this: BDDWorld, balanceStr: string) {
    const balanceWei = parseEther(balanceStr);
    const mockClient = {
      getBalance: async () => balanceWei,
    };

    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      (newTier, prevTier) => {
        if (this.state.balanceMonitorOnTierChange) {
          this.state.balanceMonitorOnTierChange(newTier, prevTier);
        }
      },
    );
    this.state.balanceMonitor = monitor;
    this.state.balanceMonitorTier = null;
    this.state.balanceMonitorCommittedTier = null;
    this.state.balanceMonitorConsecutiveAgree = 0;
    this.state.balanceMonitorLastObservedTier = null;
    this.state.balanceMonitorMatchmakingPaused = false;
    this.state.balanceMonitorOnTierChange = (newTier: string, prevTier: string) => {
      if (newTier === 'EMERGENCY') {
        this.state.balanceMonitorMatchmakingPaused = true;
      } else {
        this.state.balanceMonitorMatchmakingPaused = this.state.balanceMonitorCommittedTier === 'EMERGENCY';
      }
    };
  },
);

/**
 * Given un balance monitor con committedTier = "HEALTHY"
 *   (con balance = <N> RON)?
 */
Given(
  /un balance monitor con committedTier = "([^"]*)"(?:\s+con balance = (\S+) RON)?$/,
  function (this: BDDWorld, tier: string, balanceStr?: string) {
    const balanceWei = balanceStr ? parseEther(balanceStr) : parseEther('0.05');
    const mockClient = {
      getBalance: async () => balanceWei,
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    this.state.balanceMonitor = monitor;
    this.state.balanceMonitorCommittedTier = tier;
    this.state.balanceMonitorLastObservedTier = tier;
    this.state.balanceMonitorConsecutiveAgree = 0;
    this.state.balanceMonitorTier = tier;
  },
);

/**
 * Given un balance monitor con lastObservedTier = "CRITICAL"
 *   (con balance = <N> RON)?
 */
Given(
  /un balance monitor con lastObservedTier = "([^"]*)"(?:\s+con balance = (\S+) RON)?$/,
  function (this: BDDWorld, tier: string, balanceStr?: string) {
    const balanceWei = balanceStr ? parseEther(balanceStr) : parseEther('10');
    const mockClient = {
      getBalance: async () => balanceWei,
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    this.state.balanceMonitor = monitor;
    this.state.balanceMonitorCommittedTier = 'EMERGENCY';
    this.state.balanceMonitorLastObservedTier = tier;
    this.state.balanceMonitorConsecutiveAgree = 0;
    this.state.balanceMonitorTier = null;
  },
);

/**
 * Given un balance monitor sin timer activo
 */
Given(
  /un balance monitor sin timer activo$/,
  function (this: BDDWorld) {
    const mockClient = {
      getBalance: async () => parseEther('10'),
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    this.state.balanceMonitor = monitor;
  },
);

/**
 * Given un balance monitor
 */
Given(
  /un balance monitor$/,
  function (this: BDDWorld) {
    const mockClient = {
      getBalance: async () => parseEther('10'),
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    this.state.balanceMonitor = monitor;
  },
);

/**
 * Given un balance monitor con balance = <balance> RON
 */
Given(
  /un balance monitor con balance = (\S+) RON$/,
  function (this: BDDWorld, balanceStr: string) {
    const balanceWei = parseEther(balanceStr);
    const mockClient = {
      getBalance: async () => balanceWei,
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    this.state.balanceMonitor = monitor;
    this.state.balanceMonitorCommittedTier = null;
    this.state.balanceMonitorLastObservedTier = null;
  },
);

/**
 * Given un balance monitor con timer activo
 */
Given(
  /un balance monitor con timer activo$/,
  function (this: BDDWorld) {
    const mockClient = {
      getBalance: async () => parseEther('10'),
    };
    const monitor = new OperatorBalanceMonitor(
      mockClient as any,
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      () => {},
    );
    monitor.start();
    this.state.balanceMonitor = monitor;
  },
);

/**
 * Given balance = <balance> RON (>= 5) / WARNING / etc
 * Used in "Monitor evalua tier estaticamente" solo scenarios.
 */
Given(
  /^balance = (\S+) RON.*$/,
  function (this: BDDWorld, balanceStr: string) {
    const balanceWei = parseEther(balanceStr);
    const result = OperatorBalanceMonitor.evaluateTier(balanceWei);
    this.state.balanceMonitorTier = result;
  },
);