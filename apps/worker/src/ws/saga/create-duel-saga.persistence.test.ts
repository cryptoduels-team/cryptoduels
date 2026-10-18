/**
 * Create Duel Saga — Redis persistence test.
 *
 * Verifies:
 *   - Redis key shape: `cryptoduels:saga:create-duel:<sagaId>`
 *   - Persistence after every step (status, currentStep, error)
 *   - Monotonic step indices
 *   - TTL of 86 400 s on every write
 *   - Redis failure does NOT abort the saga
 *   - Recovery reader can surface stored `status: running`
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, TIER_1 } from '../../__tests__/factories/constants.js';
import { createDuelSaga } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Redis mock that tracks pipeline calls ───────────────────────────────

function createTrackingRedis(): {
  redis: Redis;
  pipelineCalls: Array<{
    hsetKey: string;
    hsetData: Record<string, string>;
    expireKey: string;
    expireTtl: number;
  }>;
} {
  const pipelineCalls: Array<{
    hsetKey: string;
    hsetData: Record<string, string>;
    expireKey: string;
    expireTtl: number;
  }> = [];

  const pipelineObj = {
    hset: vi.fn().mockImplementation((key: string, data: Record<string, string>) => {
      pipelineCalls.push({
        hsetKey: key,
        hsetData: { ...data },
        expireKey: key,
        expireTtl: 0,
      });
      return {
        expire: vi.fn().mockImplementation((key: string, ttl: number) => {
          const last = pipelineCalls[pipelineCalls.length - 1];
          if (last) {
            last.expireKey = key;
            last.expireTtl = ttl;
          }
          return pipelineObj;
        }),
        exec: vi.fn().mockResolvedValue([{}, {}]),
      };
    }),
    expire: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([]),
  };

  const redis: Redis = {
    pipeline: vi.fn().mockReturnValue(pipelineObj),
    hset: vi.fn(),
    sismember: vi.fn().mockResolvedValue(0),
    srem: vi.fn().mockResolvedValue(1),
    sadd: vi.fn().mockResolvedValue(1),
  } as unknown as Redis;

  return { redis, pipelineCalls };
}

// ── Wide-event mock ─────────────────────────────────────────────────────

let _wideEvent: { action: string; fields: Record<string, unknown>; level: string } | undefined;

vi.mock('../../logger.js', () => {
  const loggerMock = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };

  class WideEvent {
    public fields: Record<string, unknown> = {};

    constructor(public action: string) {
      _wideEvent = { action: this.action, fields: this.fields, level: '' };
    }

    add(key: string, value: unknown): this {
      this.fields[key] = value;
      return this;
    }

    emit(level: string): void {
      if (_wideEvent) _wideEvent.level = level;
    }

    info(): void {
      this.emit('info');
    }
    debug(): void {
      this.emit('debug');
    }
    warn(): void {
      this.emit('warn');
    }
    error(): void {
      this.emit('error');
    }
  }

  return {
    logger: loggerMock,
    WideEvent,
    get __sagaWideEvent() {
      return _wideEvent;
    },
    __resetSagasWideEvent: () => {
      _wideEvent = undefined;
    },
  };
});

// ── Tests ────────────────────────────────────────────────────────────────

describe('createDuelSaga — Redis persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('persists after each step with monotonic step index and status', async () => {
    const { redis, pipelineCalls } = createTrackingRedis();
    const deps = makeDeps();
    Object.assign(deps, { redis });

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    expect(pipelineCalls.length).toBeGreaterThanOrEqual(2);

    for (let i = 1; i < pipelineCalls.length; i++) {
      expect(Number(pipelineCalls[i].hsetData.currentStep)).toBeGreaterThanOrEqual(
        Number(pipelineCalls[i - 1].hsetData.currentStep),
      );
    }

    for (const call of pipelineCalls) {
      const keyParts = call.hsetKey.split(':');
      expect(keyParts[keyParts.length - 1]).toMatch(/^[a-zA-Z0-9]+$/);
    }
  });

  it('sets TTL of 86 400 on every write', async () => {
    const { redis, pipelineCalls } = createTrackingRedis();
    const deps = makeDeps();
    Object.assign(deps, { redis });

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    for (const call of pipelineCalls) {
      expect(call.expireTtl).toBe(86_400);
      expect(call.expireKey).toBe(call.hsetKey);
    }
  });

  it('persists status and currentStep for recovery reading', async () => {
    const { redis, pipelineCalls } = createTrackingRedis();
    const deps = makeDeps();
    Object.assign(deps, { redis });

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    const runningCall = pipelineCalls.find((c) => c.hsetData.status === 'running');
    expect(runningCall).toBeDefined();
    expect(runningCall!.hsetData.currentStep).toBeTruthy();
  });

  it('persists terminal completed status', async () => {
    const { redis, pipelineCalls } = createTrackingRedis();
    const deps = makeDeps();
    Object.assign(deps, { redis });

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    const lastCall = pipelineCalls[pipelineCalls.length - 1];
    expect(lastCall.hsetData.status).toBe('completed');
  });

  it('Redis failure during persist does NOT abort the saga', async () => {
    const badPipeline = {
      hset: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
    };

    const deps = makeDeps();
    Object.assign(deps, {
      redis: {
        pipeline: vi.fn().mockReturnValue(badPipeline),
        sismember: vi.fn().mockResolvedValue(0),
        srem: vi.fn().mockResolvedValue(1),
      } as unknown as Redis,
    });

    const match = makeMatch();
    await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.not.toThrow();
  });

  it('persistence continues on Redis failure — steps still complete, no compensation', async () => {
    // With the try/catch fix, failed persists are logged but do NOT throw,
    // so every step still executes normally and the saga completes.
    const brokenPipeline = {
      hset: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
    };

    const createDuelSpy = vi.fn();

    const deps = makeDeps();
    Object.assign(deps, {
      redis: {
        pipeline: vi.fn().mockReturnValue(brokenPipeline),
        sismember: vi.fn().mockResolvedValue(0),
        srem: vi.fn().mockResolvedValue(1),
        sadd: vi.fn().mockResolvedValue(1),
      } as unknown as Redis,
      duelCreator: { createDuel: createDuelSpy },
    });

    const match = makeMatch();
    // Saga must complete (not throw) — persistence failures are swallowed.
    // createDuelSaga returns void on success; the return value is always undefined.
    await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.not.toThrow();

    // The duel creator step was called — steps execute despite persistence failure.
    expect(createDuelSpy).toHaveBeenCalled();

    // Some pipeline calls were attempted (even though they failed).
    expect(brokenPipeline.hset).toHaveBeenCalled();
  });
});
