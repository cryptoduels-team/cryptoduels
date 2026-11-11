/**
 * Config resolution for traces + metrics.
 *
 * The SDK itself is not started here: a unit test that boots a real exporter
 * against a fake endpoint keeps timers alive and proves nothing a config test
 * does not already prove. The end-to-end path is exercised by the runbook.
 */

import { describe, expect, it } from 'vitest';
import {
  describeMisconfiguration,
  getTelemetryStatus,
  resolveTelemetryConfig,
  shutdownTelemetry,
  startTelemetry,
  watchExports,
} from './otel.js';

describe('resolveTelemetryConfig', () => {
  it('stays disabled when nothing is configured', () => {
    expect(resolveTelemetryConfig({})).toBeUndefined();
  });

  it('uses the common endpoint for both signals', () => {
    expect(resolveTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'https://axiom.test' })).toEqual({
      tracesEndpoint: 'https://axiom.test',
      metricsEndpoint: 'https://axiom.test',
    });
  });

  it('lets a per-signal endpoint win over the common one', () => {
    expect(
      resolveTelemetryConfig({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://common.test',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://traces.test/v1/traces',
      }),
    ).toEqual({
      tracesEndpoint: 'https://traces.test/v1/traces',
      metricsEndpoint: 'https://common.test',
    });
  });

  it('enables one signal when only one is configured', () => {
    expect(
      resolveTelemetryConfig({ OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'https://m.test' }),
    ).toEqual({ metricsEndpoint: 'https://m.test' });
  });

  it('rejects a non-http endpoint instead of handing it to an exporter', () => {
    expect(
      resolveTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'grpc://axiom.test' }),
    ).toBeUndefined();
  });

  it('ignores an empty string, which compose files produce', () => {
    expect(resolveTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: '   ' })).toBeUndefined();
  });

  it('trims the endpoint it returns', () => {
    expect(resolveTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: ' https://a.test ' })).toEqual({
      tracesEndpoint: 'https://a.test',
      metricsEndpoint: 'https://a.test',
    });
  });
});

describe('describeMisconfiguration', () => {
  it('says nothing when nothing is set', () => {
    expect(describeMisconfiguration({})).toEqual([]);
  });

  it('names the variable that was set but unusable', () => {
    expect(describeMisconfiguration({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'not a url' })).toEqual([
      'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
    ]);
  });

  it('names both when both are broken', () => {
    expect(
      describeMisconfiguration({
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'nope',
        OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'nope',
      }),
    ).toEqual(['OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT']);
  });

  it('blames the shared fallback when only the fallback is broken', () => {
    // Naming the signal-specific variable here would send an operator to a row
    // they never set.
    expect(describeMisconfiguration({ OTEL_EXPORTER_OTLP_ENDPOINT: 'not a url' })).toEqual([
      'OTEL_EXPORTER_OTLP_ENDPOINT',
    ]);
  });

  it('reports a variable set to an empty value instead of staying silent', () => {
    expect(describeMisconfiguration({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: '' })).toEqual([
      'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
    ]);
  });
});

describe('startTelemetry', () => {
  it('reports a disabled handle when nothing is configured and never throws', async () => {
    const events: Record<string, unknown>[] = [];
    const handle = startTelemetry(undefined, (payload) => events.push(payload));
    expect(handle.enabled).toBe(false);
    expect(events).toEqual([]);
    await expect(handle.shutdown()).resolves.toBeUndefined();
  });

  it('is flushable through shutdownTelemetry when nothing ever started', async () => {
    // The shutdown sequence calls this unconditionally; with telemetry off it
    // must be an inert no-op, not a throw that aborts the drain.
    await expect(shutdownTelemetry()).resolves.toBeUndefined();
  });

  it('flushes a started SDK through the registry without waiting on the network', async () => {
    const events: Record<string, unknown>[] = [];
    // Port 9 is discard: the exporter cannot connect, which proves the drain
    // completes on its own budget instead of hanging on the collector.
    const handle = startTelemetry({ tracesEndpoint: 'http://127.0.0.1:9/v1/traces' }, (payload) =>
      events.push(payload),
    );
    expect(handle.enabled).toBe(true);
    // The operator's only evidence that the SDK really started is this line:
    // asserting it here keeps a silent "enabled but inert" start from passing.
    expect(events).toContainEqual({ action: 'otel:started', level: 'info', signals: ['traces'] });
    await expect(shutdownTelemetry(300)).resolves.toBeUndefined();
    // Second call must be inert: the handle is gone from the registry.
    await expect(shutdownTelemetry(50)).resolves.toBeUndefined();
  });
});

describe('watchExports', () => {
  it('reports the first failed export of a signal once, and keeps counting', () => {
    const events: Record<string, unknown>[] = [];
    const before = getTelemetryStatus().exportFailures;
    const exporter = {
      export: (_batch: unknown, done: (result: unknown) => void) =>
        done({ code: 1, error: new Error('403 dataset mismatch') }),
    };
    const watched = watchExports(exporter, 'metrics', (payload) => events.push(payload));

    watched.export([], () => {});
    watched.export([], () => {});

    expect(events.filter((event) => event.action === 'otel:export_failed')).toHaveLength(1);
    expect(events[0]).toMatchObject({ signal: 'metrics', error: '403 dataset mismatch' });
    // The counter keeps counting even though the log stays quiet: the health
    // endpoint needs the trend, not just the first occurrence.
    expect(getTelemetryStatus().exportFailures - before).toBe(2);
  });

  it('says nothing when the export succeeds', () => {
    const events: Record<string, unknown>[] = [];
    const exporter = {
      export: (_batch: unknown, done: (result: unknown) => void) => done({ code: 0 }),
    };
    watchExports(exporter, 'traces', (payload) => events.push(payload)).export([], () => {});
    expect(events).toEqual([]);
  });
});

describe('startTelemetry idempotency', () => {
  it('returns the running handle instead of starting a second SDK', async () => {
    const first = startTelemetry({ tracesEndpoint: 'http://127.0.0.1:9/v1/traces' }, () => {});
    const second = startTelemetry({ tracesEndpoint: 'http://127.0.0.1:9/v1/traces' }, () => {});
    expect(second).toBe(first);
    await shutdownTelemetry(200);
  });
});
