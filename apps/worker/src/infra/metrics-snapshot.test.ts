/**
 * The metrics snapshot API must hand out COPIES.
 *
 * Two ways the store could be corrupted through a public API, both silent:
 *   1. `increment(labels)` stored the caller's object by reference, so the very
 *      common `labels.status = x; counter.increment(labels)` loop rewrote the
 *      labels of a series that had already been counted.
 *   2. `toJSON()` returned the live entries, so a consumer (or a test) editing a
 *      snapshot changed the in-memory store.
 *
 * Both produce a dashboard that disagrees with reality, with no error anywhere.
 */
import { describe, expect, it } from 'vitest';
import { metrics } from './metrics.js';

describe('metrics snapshot isolation', () => {
  it('MS.1 — mutating the labels object after increment does not rewrite the series', () => {
    const labels = { method: 'eth_call' };
    metrics.rpcRequests.increment(labels);
    labels.method = 'eth_sendRawTransaction';

    const series = metrics.rpcRequests.toJSON().series;
    expect(series).toHaveLength(1);
    expect(series[0].labels).toEqual({ method: 'eth_call' });
  });

  it('MS.2 — reusing one labels object for two series keeps them distinct', () => {
    const counter = metrics.redisCommands;
    const labels = { command: 'GET' };
    counter.increment(labels);
    labels.command = 'SET';
    counter.increment(labels);

    const byLabels = counter
      .toJSON()
      .series.map((s) => s.labels.command)
      .sort();
    expect(byLabels).toEqual(['GET', 'SET']);
  });

  it('MS.3 — editing a snapshot does not corrupt the store', () => {
    metrics.wsMessages.increment({ type: 'queue:join' }, 3);
    const first = metrics.wsMessages.toJSON();
    first.series[0].value = 999;
    first.series[0].labels.type = 'tampered';

    const second = metrics.wsMessages.toJSON();
    expect(second.series[0].value).toBe(3);
    expect(second.series[0].labels).toEqual({ type: 'queue:join' });
  });
});
