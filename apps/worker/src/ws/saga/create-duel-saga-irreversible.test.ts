/**
 * Direct unit tests for handleIrreversibleBoundary (extracted from the saga
 * body). The full saga path is currently unreachable (no step declares
 * irreversibleBoundaryIndex) — these tests cover the handler contract so the
 * fund-safety logic is verified even before the path becomes reachable.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const wideEventInstances: Array<Record<string, unknown>> = [];

vi.mock('../../logger.js', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  WideEvent: class {
    private fields: Record<string, unknown> = {};
    add(key: string, value: unknown) {
      this.fields[key] = value;
      return this;
    }
    info() {
      this.fields['level'] = 'info';
      wideEventInstances.push({ ...this.fields });
    }
    warn() {
      this.fields['level'] = 'warn';
      wideEventInstances.push({ ...this.fields });
    }
    error() {
      this.fields['level'] = 'error';
      wideEventInstances.push({ ...this.fields });
    }
  },
}));

const enqueueDLQ = vi.fn();
vi.mock('./dlq.js', () => ({
  DLQ_KEY: 'dlq:sagas',
  enqueueDLQ: (...args: unknown[]) => enqueueDLQ(...args),
}));

import type { Redis } from 'ioredis';
import { resetProcessedEventKeys } from './create-duel-saga-idempotency.js';
import { handleIrreversibleBoundary } from './create-duel-saga-irreversible.js';

function makeCtx() {
  return {
    sagaId: '0xaaa:0xbbb',
    status: 'running',
    error: 'post-resolve failed',
    gameType: 0 as const,
    tierId: 1,
    currentStep: 4,
  };
}

function makeDeps(overrides?: { hset?: ReturnType<typeof vi.fn> }) {
  return {
    redis: { hset: overrides?.hset ?? vi.fn().mockResolvedValue(1) } as unknown as Redis,
  };
}

describe('handleIrreversibleBoundary', () => {
  beforeEach(() => {
    wideEventInstances.length = 0;
    enqueueDLQ.mockReset().mockResolvedValue(undefined);
    resetProcessedEventKeys();
  });

  it('IRREV.1 — marks failed-needs-manual, emits error wide event, enqueues DLQ', async () => {
    const ctx = makeCtx();
    const deps = makeDeps();

    await handleIrreversibleBoundary(
      ctx,
      { player1: '0x1' as `0x${string}`, player2: '0x2' as `0x${string}` },
      deps,
      '0xdead' as `0x${string}`,
      Date.now(),
    );

    expect(ctx.status).toBe('failed-needs-manual');
    expect(deps.redis.hset).toHaveBeenCalledWith('dlq:sagas:state:0xaaa:0xbbb', {
      status: 'failed-needs-manual',
      error: 'post-resolve failed',
    });
    const errorEvents = wideEventInstances.filter((e) => e['level'] === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(errorEvents[0]['outcome']).toBe('error');
    expect(errorEvents[0]['duelId']).toBe('0xdead');
    expect(enqueueDLQ).toHaveBeenCalledTimes(1);
    expect(enqueueDLQ.mock.calls[0][5]).toBe(true); // irreversible flag
  });

  it('IRREV.2 — wide event fires BEFORE the DLQ attempt; DLQ failure propagates', async () => {
    const ctx = makeCtx();
    enqueueDLQ.mockRejectedValue(new Error('redis down'));

    await expect(
      handleIrreversibleBoundary(
        ctx,
        { player1: '0x1' as `0x${string}`, player2: '0x2' as `0x${string}` },
        makeDeps(),
        undefined,
        Date.now(),
      ),
    ).rejects.toThrow('redis down');

    // Canonical log line must have fired even though the DLQ threw
    const errorEvents = wideEventInstances.filter((e) => e['level'] === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(enqueueDLQ).toHaveBeenCalledTimes(1);
  });

  it('IRREV.3 — no redis: hset skipped, DLQ still enqueued, no throw', async () => {
    const ctx = makeCtx();

    await expect(
      handleIrreversibleBoundary(
        ctx,
        { player1: '0x1' as `0x${string}`, player2: '0x2' as `0x${string}` },
        { redis: undefined },
        undefined,
        Date.now(),
      ),
    ).resolves.toBeUndefined();

    const errorEvents = wideEventInstances.filter((e) => e['level'] === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(enqueueDLQ).toHaveBeenCalledTimes(1);
  });
});
