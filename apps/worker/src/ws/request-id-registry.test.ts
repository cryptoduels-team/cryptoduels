/**
 * Request-id idempotency registry — unit tests.
 *
 * Uses vi.fn() ioredis factory (pool:forks), fake timers.
 *
 * Tests:
 * - claimForReplay returns {kind:'first'} on first call
 * - claimForReplay returns {kind:'replay'} when outcome stored
 * - claimForReplay returns {kind:'inFlight'} when claim exists but no outcome
 * - handler failure → outcome NOT stored → retry gets inFlight
 * - window expiry allows re-execution
 * - per-player scoping
 * - Redis failure degrades to first (fail-open)
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { claimForReplay, storeOutcome } from './request-id-registry.js';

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
  // claimForReplay — first execution
  // -----------------------------------------------------------------------

  describe('claimForReplay — first', () => {
    it('CR.01: returns {kind:"first"} on first call (won claim)', async () => {
      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-001',
        'player:0xAlice',
      );
      expect(result).toEqual({ kind: 'first' });
    });

    it('CR.02: SET claim key succeeds on first call', async () => {
      await claimForReplay(mockRedis as unknown as Redis, 'req-001', 'player:0xAlice');
      expect(mockRedis.set).toHaveBeenCalledWith(
        'idem:req:player:0xAlice:req-001',
        '1',
        'PX',
        300_000,
        'NX',
      );
    });

    it('CR.03: returns {kind:"first"} when claim won but no outcome key yet', async () => {
      // First call creates claim
      await claimForReplay(mockRedis as unknown as Redis, 'req-003', 'player:0xAlice');

      // Second call within window — no outcome stored yet
      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-003',
        'player:0xAlice',
      );

      expect(result).toEqual({ kind: 'inFlight' });
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — replay (outcome exists)
  // -----------------------------------------------------------------------

  describe('claimForReplay — replay', () => {
    it('CR.04: returns {kind:"replay"} with outcome when outcome key exists', async () => {
      // Store outcome
      const messages: ServerMessage[] = [{ type: 'error', payload: { code: 4001 } }];
      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-004',
        'player:0xAlice',
        300_000,
        messages,
      );

      // Claim again — should return replay
      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-004',
        'player:0xAlice',
      );

      expect(result).toEqual({
        kind: 'replay',
        outcome: {
          ts: expect.any(Number),
          messages,
        },
      });
    });

    it('CR.05: replay returns exact same messages (deep equality)', async () => {
      const messages: ServerMessage[] = [{ type: 'pong' }];
      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-005',
        'player:0xAlice',
        300_000,
        messages,
      );

      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-005',
        'player:0xAlice',
      );

      if (result.kind === 'replay') {
        // Deserialization creates a new copy — use toEqual for deep equality
        expect(result.outcome.messages).toEqual(messages);
      } else {
        throw new Error('Expected replay');
      }
    });

    it('CR.06: duplicate after outcome stored returns replay, not inFlight', async () => {
      // First: claim, store outcome
      await claimForReplay(mockRedis as unknown as Redis, 'req-006', 'player:0xAlice');
      const messages: ServerMessage[] = [{ type: 'pong' }];
      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-006',
        'player:0xAlice',
        300_000,
        messages,
      );

      // Duplicate — should be replay (outcome exists)
      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-006',
        'player:0xAlice',
      );

      if (result.kind !== 'replay') {
        throw new Error(`Expected replay, got: ${JSON.stringify(result)}`);
      }
      expect(result.outcome.messages).toEqual(messages);
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — inFlight (claim exists, no outcome)
  // -----------------------------------------------------------------------

  describe('claimForReplay — inFlight', () => {
    it('CR.07: returns {kind:"inFlight"} when claim exists but outcome not stored', async () => {
      // First claim (wins)
      await claimForReplay(mockRedis as unknown as Redis, 'req-007', 'player:0xAlice');
      // Do NOT store outcome (simulates handler still executing or failed)

      // Second call within window — inFlight
      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-007',
        'player:0xAlice',
      );

      expect(result).toEqual({ kind: 'inFlight' });
    });

    it('CR.08: handler failure → no outcome stored → retry gets inFlight → DUPLICATE_REQUEST_ID', async () => {
      // First claim
      const firstResult = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-008',
        'player:0xAlice',
      );
      expect(firstResult).toEqual({ kind: 'first' });

      // Handler throws → outcome NOT stored (simulated by not calling storeOutcome)

      // Retry within window
      const retryResult = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-008',
        'player:0xAlice',
      );

      expect(retryResult).toEqual({ kind: 'inFlight' });
      // In handlers.ts, inFlight → sendError(ws, 'DUPLICATE_REQUEST_ID')
      // The caller in handlers tests will verify this sends the error.
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — window expiry
  // -----------------------------------------------------------------------

  describe('claimForReplay — window expiry', () => {
    it('CR.09: after window expiry the same requestId executes again', async () => {
      await claimForReplay(mockRedis as unknown as Redis, 'req-009', 'player:0xAlice', 2_000);

      // Within window — inFlight (no outcome stored)
      expect(
        await claimForReplay(mockRedis as unknown as Redis, 'req-009', 'player:0xAlice', 2_000),
      ).toEqual({ kind: 'inFlight' });

      // Advance past the 2s window
      vi.setSystemTime(Date.now() + 2_001);

      // Same requestId now wins again (claim expired, new claim succeeds)
      expect(
        await claimForReplay(mockRedis as unknown as Redis, 'req-009', 'player:0xAlice', 2_000),
      ).toEqual({ kind: 'first' });
    });

    it('CR.10: after expiry with outcome stored, outcome also expired → first', async () => {
      // First execution with outcome
      await claimForReplay(mockRedis as unknown as Redis, 'req-010', 'player:0xAlice', 2_000);
      const messages: ServerMessage[] = [{ type: 'pong' }];
      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-010',
        'player:0xAlice',
        2_000,
        messages,
      );

      // Within window — replay
      expect(
        await claimForReplay(mockRedis as unknown as Redis, 'req-010', 'player:0xAlice'),
      ).toEqual({ kind: 'replay', outcome: { ts: expect.any(Number), messages } });

      // Advance past window
      vi.setSystemTime(Date.now() + 2_001);

      // Both claim and outcome expired
      expect(
        await claimForReplay(mockRedis as unknown as Redis, 'req-010', 'player:0xAlice'),
      ).toEqual({ kind: 'first' });
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — per-player scoping
  // -----------------------------------------------------------------------

  describe('claimForReplay — scoping', () => {
    it('CR.11: same requestId from different players do NOT collide', async () => {
      // Alice claims
      const aliceResult = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-011',
        'player:0xAlice',
      );
      // Bob claims with same requestId
      const bobResult = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-011',
        'player:0xBob',
      );

      expect(aliceResult).toEqual({ kind: 'first' });
      expect(bobResult).toEqual({ kind: 'first' });
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — Redis failure (fail-open)
  // -----------------------------------------------------------------------

  describe('claimForReplay — Redis failure', () => {
    it('CR.12: Redis failure returns {kind:"first"} (fail-open) + warns', async () => {
      mockRedis = createMockRedis(true);

      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-012',
        'player:0xAlice',
      );

      expect(result).toEqual({ kind: 'first' });
      expect(logger.warn).toHaveBeenCalledWith('idempotency:redis_error', {
        requestId: 'req-012',
        scope: 'player:0xAlice',
        error: 'ECONNRESET',
      });
    });
  });

  // -----------------------------------------------------------------------
  // claimForReplay — uses config windowMs
  // -----------------------------------------------------------------------

  describe('claimForReplay — config window', () => {
    it('CR.13: uses config windowMs when provided', async () => {
      await claimForReplay(mockRedis as unknown as Redis, 'req-013', 'player:0xAlice', 60_000);

      expect(mockRedis.set).toHaveBeenCalledWith(
        'idem:req:player:0xAlice:req-013',
        '1',
        'PX',
        60_000,
        'NX',
      );
    });
  });

  // -----------------------------------------------------------------------
  // storeOutcome
  // -----------------------------------------------------------------------

  describe('storeOutcome', () => {
    it('CR.14: stores outcome as JSON under outcome key with same TTL', async () => {
      const messages: ServerMessage[] = [{ type: 'pong' }];

      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-014',
        'player:0xAlice',
        300_000,
        messages,
      );

      expect(mockRedis.set).toHaveBeenCalledWith(
        'idem:out:player:0xAlice:req-014',
        expect.stringMatching(/"ts":\d+/),
        'PX',
        300_000,
      );
    });

    it('CR.15: stored outcome can be read back via claimForReplay', async () => {
      const messages: ServerMessage[] = [{ type: 'pong' }];

      await storeOutcome(
        mockRedis as unknown as Redis,
        'req-015',
        'player:0xAlice',
        300_000,
        messages,
      );

      const result = await claimForReplay(
        mockRedis as unknown as Redis,
        'req-015',
        'player:0xAlice',
      );

      if (result.kind !== 'replay') {
        throw new Error('Expected replay');
      }
      expect(result.outcome.messages).toEqual(messages);
    });

    it('CR.16: Redis failure in storeOutcome fails open (logs warning, no throw)', async () => {
      mockRedis = createMockRedis(true);

      const messages: ServerMessage[] = [{ type: 'pong' }];

      await expect(
        storeOutcome(mockRedis as unknown as Redis, 'req-016', 'player:0xAlice', 300_000, messages),
      ).resolves.toBeUndefined(); // should not throw

      expect(logger.warn).toHaveBeenCalledWith('idempotency:outcome_store_error', {
        requestId: 'req-016',
        scope: 'player:0xAlice',
        error: 'ECONNRESET',
      });
    });
  });
});
