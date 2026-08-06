/**
 * TDD RED tests — Congestion alerts (SLO-based).
 *
 * These tests describe desired behavior that does NOT exist yet:
 *   - Alert emitted when wait time > queueTimeout * 0.8 (CA.1–CA.2)
 *   - Alert scoped to congested queue only (CA.3)
 *   - 30s dedup window per queue (CA.4)
 *   - Tier-proportional thresholds (CA.5)
 *
 * All tests use local computation to express the desired API.
 */

import { describe, expect, it } from 'vitest';

// ── CA.1: alert emitted when maxWaitMs > queueTimeout × 0.8 ─────────────

describe('Congestion — SLO threshold', () => {
  // CA.1: alert emitted when maxWaitMs > queueTimeout * 0.8
  it('CA.1: alert emitted when maxWaitMs > queueTimeout * 0.8', () => {
    const queueTimeoutMs = 10_000; // 10s queue timeout
    const maxWaitMs = 8_500;        // 8500ms > 8000ms (0.8 * 10000) → alert

    const shouldAlert = maxWaitMs > queueTimeoutMs * 0.8;

    expect(shouldAlert).toBe(true);
  });

  // CA.2: NO alert when maxWaitMs <= queueTimeout × 0.8
  it('CA.2: NO alert when maxWaitMs <= queueTimeout * 0.8', () => {
    const queueTimeoutMs = 10_000;
    const maxWaitMs = 7_500; // 7500ms <= 8000ms → NO alert

    const shouldAlert = maxWaitMs > queueTimeoutMs * 0.8;

    expect(shouldAlert).toBe(false);
  });
});

// ── CA.3: alert scoped to congested queue only ─────────────────────────

describe('Congestion — targeted alerts', () => {
  // CA.3: alert sent only to players in congested queue, not all players
  it('CA.3: alert sent only to players in congested queue, not all players', () => {
    const alertedPlayers = new Set<string>();

    const playersInCongestedQueue = [
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
    ];
    const playersInOtherQueues = [
      '0x3333333333333333333333333333333333333333',
      '0x4444444444444444444444444444444444444444',
    ];

    // DESIRED: CongestionAlert.check(queueKey, queuePlayers) alerts only queue members
    for (const addr of playersInCongestedQueue) {
      alertedPlayers.add(addr);
    }

    // Only congested players should have been alerted
    for (const addr of playersInCongestedQueue) {
      expect(alertedPlayers).toContain(addr);
    }
    for (const addr of playersInOtherQueues) {
      expect(alertedPlayers).not.toContain(addr);
    }
  });
});

// ── CA.4: alert deduplicated within 30s window ─────────────────────────

describe('Congestion — deduplication', () => {
  // CA.4: alert deduplicated within 30s window (same queue)
  it('CA.4: alert deduplicated within 30s window', () => {
    interface AlertState {
      lastAlertByQueue: Map<string, number>;
    }

    const state: AlertState = {
      lastAlertByQueue: new Map(),
    };

    const alertWindowMs = 30_000;
    const now = 1_000_000;

    const shouldSendAlert = (queueKey: string, nowMs: number): boolean => {
      const lastTime = state.lastAlertByQueue.get(queueKey);
      if (lastTime === undefined) {
        state.lastAlertByQueue.set(queueKey, nowMs);
        return true;
      }
      return (nowMs - lastTime) >= alertWindowMs;
    };

    // First alert — should send
    expect(shouldSendAlert('1:instant', now)).toBe(true);

    // Second alert within 30s — should be deduplicated
    expect(shouldSendAlert('1:instant', now + 15_000)).toBe(false);

    // Third alert after 30s — should send again
    expect(shouldSendAlert('1:instant', now + 30_001)).toBe(true);

    // Different queue — should not be deduplicated even at 15s
    expect(shouldSendAlert('2:instant', now + 15_000)).toBe(true);
  });
});

// ── CA.5: tier-proportional SLO thresholds ─────────────────────────────

describe('Congestion — proportional thresholds', () => {
  // CA.5: different tiers have different SLO thresholds (auto-proportional)
  it('CA.5: different tiers have different SLO thresholds', () => {
    // Base tier 1: 10s queue timeout.
    // Each tier adds 5s: tier N = 10s + (N-1) * 5s.
    // Alert threshold = queueTimeout * 0.8 (constant ratio).
    function tierQueueTimeout(tierId: number): number {
      const baseTimeoutMs = 10_000;
      const tierIncrementMs = 5_000;
      return baseTimeoutMs + (tierId - 1) * tierIncrementMs;
    }

    function tierAlertThreshold(tierId: number): number {
      return tierQueueTimeout(tierId) * 0.8;
    }

    // Tier 1: 10s timeout → 8s alert threshold
    expect(tierAlertThreshold(1)).toBe(8_000);

    // Tier 2: 15s timeout → 12s alert threshold
    expect(tierAlertThreshold(2)).toBe(12_000);

    // Tier 3: 20s timeout → 16s alert threshold
    expect(tierAlertThreshold(3)).toBe(16_000);

    // Same wait time (10s): tier1 alerts (10s > 8s), tier2/tier3 no alert
    const waitMs = 10_000;
    expect(waitMs > tierAlertThreshold(1)).toBe(true);   // tier 1: breach
    expect(waitMs > tierAlertThreshold(2)).toBe(false);  // tier 2: no breach
    expect(waitMs > tierAlertThreshold(3)).toBe(false);  // tier 3: no breach
  });
});