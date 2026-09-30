/**
 * Metrics module tests — counters, gauges, histograms, snapshot.
 *
 * Tests the lightweight in-process metrics registry used for /metricsz.
 * No external dependencies — pure unit tests.
 */

import { describe, expect, it } from 'vitest';
import { metrics } from './metrics.js';

describe('metrics', () => {
  describe('Counter', () => {
    it('D2.M1 — increments counter with labels', () => {
      // Use a unique label to avoid cross-test contamination
      const label = { method: 'test_increment', status: 'ok' };
      metrics.rpcRequests.increment(label);
      metrics.rpcRequests.increment(label);
      metrics.rpcRequests.increment(label, 3);

      const entries = metrics.rpcRequests.toJSON();
      const entry = entries.find(
        (e) =>
          e.labels.cryptoduels_method === 'test_increment' && e.labels.cryptoduels_status === 'ok',
      );
      expect(entry).toBeDefined();
      expect(entry?.value).toBe(5); // 1 + 1 + 3
    });

    it('D2.M2 — rejects negative delta', () => {
      expect(() => metrics.matchmakingMatches.increment({}, -1)).toThrow(RangeError);
    });
  });

  describe('Gauge', () => {
    it('D2.M3 — set, inc, dec work correctly', () => {
      metrics.wsConnectionsActive.set(10);
      expect(metrics.wsConnectionsActive.toJSON()).toBe(10);

      metrics.wsConnectionsActive.inc(5);
      expect(metrics.wsConnectionsActive.toJSON()).toBe(15);

      metrics.wsConnectionsActive.dec(3);
      expect(metrics.wsConnectionsActive.toJSON()).toBe(12);
    });
  });

  describe('Histogram', () => {
    it('D2.M4 — records values and computes percentiles', () => {
      // Observe a set of values to get deterministic percentiles
      const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
      for (const v of values) {
        metrics.duelResolutionLatency.observe(v);
      }

      const result = metrics.duelResolutionLatency.toJSON();
      expect(result.count).toBeGreaterThanOrEqual(values.length);
      expect(result.p50).toBeGreaterThan(0);
      expect(result.p95).toBeGreaterThan(result.p50);
      expect(result.mean).toBeGreaterThan(0);
    });
  });

  describe('snapshot', () => {
    it('D2.M5 — snapshot returns all metric groups with timestamp', () => {
      const snap = metrics.snapshot() as Record<string, unknown>;
      expect(snap).toHaveProperty('timestamp');
      expect(snap).toHaveProperty('rpc');
      expect(snap).toHaveProperty('matchmaking');
      expect(snap).toHaveProperty('duels');
      expect(snap).toHaveProperty('ws');
      expect(snap).toHaveProperty('delivery');
      expect(snap).toHaveProperty('redis');

      // timestamp is ISO string
      expect(typeof snap.timestamp).toBe('string');
      expect(() => new Date(snap.timestamp as string)).not.toThrow();
    });
  });
});
