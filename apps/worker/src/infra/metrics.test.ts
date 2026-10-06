/**
 * Metrics module tests — counters, gauges, histograms, snapshot.
 *
 * Tests the lightweight in-process metrics registry used for /metricsz.
 * No external dependencies — pure unit tests.
 */

import { describe, expect, it } from 'vitest';
import { METRIC_PREFIX, metrics } from './metrics.js';

describe('metrics', () => {
  describe('Counter', () => {
    it('D2.M1 — increments counter with labels', () => {
      // Use a unique label to avoid cross-test contamination
      const label = { method: 'test_increment', status: 'ok' };
      metrics.rpcRequests.increment(label);
      metrics.rpcRequests.increment(label);
      metrics.rpcRequests.increment(label, 3);

      const { series } = metrics.rpcRequests.toJSON();
      const entry = series.find(
        (e) => e.labels.method === 'test_increment' && e.labels.status === 'ok',
      );
      expect(entry).toBeDefined();
      expect(entry?.value).toBe(5); // 1 + 1 + 3
    });

    it('D2.M2 — rejects negative delta', () => {
      expect(() => metrics.matchmakingMatches.increment({}, -1)).toThrow(RangeError);
    });

    it('D2.M6 — counters carry the cryptoduels_ namespace prefix', () => {
      expect(metrics.rpcRequests.toJSON().name).toBe(`${METRIC_PREFIX}rpc_requests_total`);
      expect(metrics.wsMessages.toJSON().name).toBe(`${METRIC_PREFIX}ws_messages_total`);
    });
  });

  describe('Gauge', () => {
    it('D2.M3 — set, inc, dec work correctly', () => {
      metrics.wsConnectionsActive.set(10);
      expect(metrics.wsConnectionsActive.toJSON().value).toBe(10);

      metrics.wsConnectionsActive.inc(5);
      expect(metrics.wsConnectionsActive.toJSON().value).toBe(15);

      metrics.wsConnectionsActive.dec(3);
      expect(metrics.wsConnectionsActive.toJSON().value).toBe(12);
    });

    it('D2.M7 — gauges carry the cryptoduels_ namespace prefix', () => {
      expect(metrics.wsConnectionsActive.toJSON().name).toBe(
        `${METRIC_PREFIX}ws_connections_active`,
      );
      expect(metrics.deliveryPending.toJSON().name).toBe(`${METRIC_PREFIX}delivery_pending`);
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

    it('D2.M8 — histogram exposes cumulative le buckets ending in +Inf', () => {
      // Fresh local instance keeps the bucket math deterministic.
      const h = metrics.duelResolutionLatency.toJSON();
      expect(h.buckets.length).toBeGreaterThan(1);
      // Cumulative: counts are monotonically non-decreasing…
      for (let i = 1; i < h.buckets.length; i++) {
        expect(h.buckets[i].count).toBeGreaterThanOrEqual(h.buckets[i - 1].count);
      }
      // …and the final bucket is +Inf with the total count.
      const last = h.buckets[h.buckets.length - 1];
      expect(last.le).toBe(Number.POSITIVE_INFINITY);
      expect(last.count).toBe(h.count);
    });

    it('D2.M9 — ignores non-finite observations', () => {
      const before = metrics.duelResolutionLatency.toJSON().count;
      metrics.duelResolutionLatency.observe(Number.NaN);
      metrics.duelResolutionLatency.observe(Number.POSITIVE_INFINITY);
      expect(metrics.duelResolutionLatency.toJSON().count).toBe(before);
    });

    it('D2.M10 — histogram carries the cryptoduels_ namespace prefix', () => {
      expect(metrics.duelResolutionLatency.toJSON().name).toBe(
        `${METRIC_PREFIX}duel_resolution_latency_ms`,
      );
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

    it('D2.M11 — every snapshot series name is namespaced', () => {
      const snap = metrics.snapshot() as Record<string, { name?: string }>;
      for (const group of ['rpc', 'matchmaking', 'duels', 'ws', 'delivery', 'redis']) {
        const value = snap[group] as Record<string, { name?: string }>;
        for (const metric of Object.values(value)) {
          if (metric && typeof metric === 'object' && 'name' in metric) {
            expect(metric.name?.startsWith(METRIC_PREFIX)).toBe(true);
          }
        }
      }
    });
  });
});
