/**
 * The duration instrument, tested through a real MeterProvider.
 *
 * Assertions read the exported data points instead of the internal recorders, so
 * the test pins what a backend would actually receive: the metric name, its unit,
 * and the attributes that make p95 attributable to one operation.
 */

import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { recordOp, timeOp } from './telemetry.js';

const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
const provider = new MeterProvider({
  readers: [new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 60_000 })],
});

interface DataPoint {
  readonly attributes: Record<string, unknown>;
  readonly value: { readonly count: number; readonly sum?: number };
}

async function durationPoints(): Promise<readonly DataPoint[]> {
  await provider.forceFlush();
  const collected = exporter.getMetrics();
  const resourceMetrics = collected[collected.length - 1];
  if (resourceMetrics === undefined) return [];
  const points: DataPoint[] = [];
  for (const scope of resourceMetrics.scopeMetrics) {
    for (const metric of scope.metrics) {
      if (metric.descriptor.name !== 'op.duration') continue;
      points.push(...(metric.dataPoints as unknown as DataPoint[]));
    }
  }
  return points;
}

beforeAll(() => {
  metrics.setGlobalMeterProvider(provider);
});

beforeEach(() => {
  exporter.reset();
});

afterAll(async () => {
  await provider.shutdown();
});

describe('recordOp', () => {
  it('records a duration in milliseconds with its operation attribute', async () => {
    recordOp('queue.position_push', 'ok', 42);
    const points = await durationPoints();
    const point = points.find((candidate) => candidate.attributes.op === 'queue.position_push');
    expect(point).toBeDefined();
    expect(point?.attributes['op.outcome']).toBe('ok');
    expect(point?.value.count).toBe(1);
    expect(point?.value.sum).toBe(42);
  });

  it('keeps the outcome on the same operation so errors do not hide inside p95', async () => {
    recordOp('ws.message', 'ok', 5);
    recordOp('ws.message', 'error', 7);
    const points = await durationPoints();
    const outcomes = points
      .filter((candidate) => candidate.attributes.op === 'ws.message')
      .map((candidate) => candidate.attributes['op.outcome']);
    expect(outcomes.sort()).toEqual(['error', 'ok']);
  });

  it('carries extra attributes used to split a percentile by tier', async () => {
    recordOp('matchmaking.try_match', 'ok', 3, { tierId: 2 });
    const points = await durationPoints();
    const point = points.find((candidate) => candidate.attributes.op === 'matchmaking.try_match');
    expect(point?.attributes.tierId).toBe(2);
  });
});

describe('timeOp', () => {
  it('returns the value and records ok', async () => {
    await expect(timeOp('ws.message', async () => 'value')).resolves.toBe('value');
    const points = await durationPoints();
    expect(
      points.some(
        (point) => point.attributes.op === 'ws.message' && point.attributes['op.outcome'] === 'ok',
      ),
    ).toBe(true);
  });

  it('rethrows the original error and records the error outcome', async () => {
    const boom = new Error('boom');
    await expect(
      timeOp('matchmaking.try_match', () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    const points = await durationPoints();
    expect(
      points.some(
        (point) =>
          point.attributes.op === 'matchmaking.try_match' &&
          point.attributes['op.outcome'] === 'error',
      ),
    ).toBe(true);
  });

  it('never reports a negative duration', async () => {
    await timeOp('queue.position_push', () => undefined);
    const points = await durationPoints();
    const point = points.find((candidate) => candidate.attributes.op === 'queue.position_push');
    expect(point?.value.sum).toBeGreaterThanOrEqual(0);
  });
});
