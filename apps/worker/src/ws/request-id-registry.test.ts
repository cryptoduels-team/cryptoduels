/**
 * Request-id idempotency registry — unit tests.
 *
 * Uses vi.fn() ioredis factory (pool:forks), fake timers.
 *
 * Tests:
 * - first call wins, duplicate within window rejected
 * - window expiry allows re-execution
 * - per-player scoping
 * - Redis failure degrades to execute-with-warning
 */

import type { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { claimRequestId } from './request-id-registry.js';

// ---------------------------------------------------------------------------
// Redis mock factory — vi.fn() pattern per vitest-worker-testing skill
// ---------------------------------------------------------------------------

interface MockRedis {
  set: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

let mockRedis: MockRedis;

function createMockRedis(shouldError = false): MockRedis {
  const store = new Map<string, { value: string; expiry: number }>();
  return {
    set: vi.fn(async (key: string, value: string, ...args: unknown[]) => {
      if (shouldError) throw new Error('ECONNRESET');
      // Parse NX/PX options from ioredis positional args
      // e.g. 'PX', 300000, 'NX' — NX has no value, PX does
      let nx = false;
      let px: number | undefined;
      let i = 0;
      while (i < args.length) {
        const arg = args[i];
        if (arg === 'NX') {
          nx = true;
          i++;
        } else if (arg === 'PX' && typeof args[i + 1] === 'number') {
          px = args[i + 1] as number;
          i += 2;
        } else {
          i++;
        }
      }
      // Clean expired entries first (Redis auto-evicts on access)
      for (const [k, entry] of store) {
        if (entry.expiry && Date.now() > entry.expiry) {
          store.delete(k);
        }
      }
      const existing = store.get(key);
      if (nx && existing !== undefined) {
        return null; // key already exists
      }
      store.set(key, { value, expiry: px ? Date.now() + px : 0 });
      return 'OK';
    }),
    get: vi.fn(async (key: string) => {
      if (shouldError) throw new Error('ECONNRESET');
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiry && Date.now() > entry.expiry) {
        store.delete(key);
        return null;
      }
      return entry.value;
    }),
    close: vi.fn(),
  };
}

// ---------------------------------------------------------------------------
// ioredis module mock
// ---------------------------------------------------------------------------

vi.mock('ioredis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ioredis')>();
  return {
    ...actual,
    Redis: vi.fn(() => mockRedis),
  };
});

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

describe('request-id-registry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockRedis = createMockRedis();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // Happy path — SET NX PX atomicity
  // -----------------------------------------------------------------------

  describe('claimRequestId', () => {
    it('IR-01: first call wins (returns true, SET succeeds)', async () => {
      const result = await claimRequestId(
        mockRedis as unknown as Redis,
        'req-001',
        'player:0xAlice',
      );
      expect(result).toBe(true);
      expect(mockRedis.set).toHaveBeenCalledWith(
        'idem:req:player:0xAlice:req-001',
        '1',
        'PX',
        300_000,
        'NX',
      );
    });

    it('IR-02: duplicate within window is rejected (returns false)', async () => {
      // First call wins
      await claimRequestId(mockRedis as unknown as Redis, 'req-002', 'player:0xAlice');
      // Second call within window loses
      const result = await claimRequestId(
        mockRedis as unknown as Redis,
        'req-002',
        'player:0xAlice',
      );
      expect(result).toBe(false);
    });

    it('IR-03: same requestId from different player does NOT collide', async () => {
      // Alice claims
      const aliceWon = await claimRequestId(
        mockRedis as unknown as Redis,
        'req-003',
        'player:0xAlice',
      );
      // Bob claims with same requestId — different scope, should win
      const bobWon = await claimRequestId(mockRedis as unknown as Redis, 'req-003', 'player:0xBob');

      expect(aliceWon).toBe(true);
      expect(bobWon).toBe(true);
    });

    it('IR-04: after window expiry the same requestId executes again', async () => {
      // Alice claims with a 2-second window
      await claimRequestId(mockRedis as unknown as Redis, 'req-004', 'player:0xAlice', 2_000);

      // Same call within window — rejected
      expect(
        await claimRequestId(mockRedis as unknown as Redis, 'req-004', 'player:0xAlice', 2_000),
      ).toBe(false);

      // Advance past the 2s window
      vi.setSystemTime(Date.now() + 2_001);

      // Same requestId now wins again
      expect(
        await claimRequestId(mockRedis as unknown as Redis, 'req-004', 'player:0xAlice', 2_000),
      ).toBe(true);
    });

    it('IR-05: Redis failure degrades — logs warning, returns true (fail-open)', async () => {
      // Replace mock with error-throwing version
      mockRedis = createMockRedis(true);

      const result = await claimRequestId(
        mockRedis as unknown as Redis,
        'req-005',
        'player:0xAlice',
      );

      expect(result).toBe(true); // fail-open: let command run
      expect(logger.warn).toHaveBeenCalledWith('idempotency:redis_error', {
        requestId: 'req-005',
        scope: 'player:0xAlice',
        error: 'ECONNRESET',
      });
    });

    it('IR-06: uses config windowMs when provided (default 300000)', async () => {
      await claimRequestId(mockRedis as unknown as Redis, 'req-006', 'player:0xAlice', 60_000);

      expect(mockRedis.set).toHaveBeenCalledWith(
        'idem:req:player:0xAlice:req-006',
        '1',
        'PX',
        60_000,
        'NX',
      );
    });
  });
});
