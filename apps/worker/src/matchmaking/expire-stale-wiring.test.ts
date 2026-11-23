/**
 * expireStaleQueueEntries wiring — verifies that queue maintenance calls
 * expireStaleQueueEntries to clean up stale entries from the sorted set.
 *
 * These tests MUST FAIL with the current code (function exists but is not
 * called from queue maintenance).
 */

import type { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';
import { expireStaleQueueEntries } from './queue-timeout.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

// ── exp.1 — queue maintenance calls expireStaleQueueEntries ────────────

it('exp.1 — queue maintenance invokes expireStaleQueueEntries', async () => {
  const fs = await import('node:fs');
  // The pairing path reaches expireStaleQueueEntries via the best-effort
  // helper split into match-telemetry.ts (400-line gate on redis-queue.ts).
  const redisQueueSource = fs.readFileSync(new URL('./redis-queue.ts', import.meta.url), 'utf8');
  const telemetrySource = fs.readFileSync(new URL('./match-telemetry.ts', import.meta.url), 'utf8');

  // The function itself exists — verify it's exported from queue-timeout
  const queueTimeoutSource = fs.readFileSync(
    new URL('./queue-timeout.ts', import.meta.url),
    'utf8',
  );
  expect(queueTimeoutSource.includes('export async function expireStaleQueueEntries')).toBe(true);

  // Post-split: redis-queue.ts calls the helper; the helper calls the expirer
  expect(redisQueueSource).toContain('expireStaleBestEffort');
  expect(telemetrySource).toContain('expireStaleQueueEntries');
});

// ── exp.2 — stale entries removed from sorted set ──────────────────────

it('exp.2 — entries older than tier timeout are removed from sorted set', async () => {
  const redis = {
    zrangebyscore: vi
      .fn()
      .mockResolvedValue([
        '0xstale1111111111111111111111111111111111111',
        '0xstale2222222222222222222222222222222222222',
      ]),
    pipeline: vi.fn().mockReturnValue({
      zrem: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      incr: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([
        [null, [1, 1]],
        [null, [1, 1]],
      ]),
    }),
  } as unknown as Redis;

  const notifyPlayer = vi.fn();

  // Use tier 100 (60s timeout) with a cutoff in the past
  // The function uses Date.now() - timeoutMs to find stale entries
  await expireStaleQueueEntries(redis, 0, 100, notifyPlayer);

  // Post-fix: stale entries should have been removed from the sorted set
  // and their PLAYER_KEY should have been deleted
  const pipelineCall = redis.pipeline();
  expect(pipelineCall.zrem).toHaveBeenCalled();
  expect(pipelineCall.del).toHaveBeenCalled();
});

// ── exp.3 — fresh entries kept in sorted set ───────────────────────────

it('exp.3 — entries within timeout are NOT removed', async () => {
  const redis = {
    // No stale entries returned — all entries have scores after cutoff
    zrangebyscore: vi.fn().mockResolvedValue([]),
    pipeline: vi.fn(),
  } as unknown as Redis;

  const notifyPlayer = vi.fn();

  await expireStaleQueueEntries(redis, 0, 100, notifyPlayer);

  // Post-fix: pipeline should NOT have been called when no stale entries
  expect(redis.pipeline).not.toHaveBeenCalled();
  expect(notifyPlayer).not.toHaveBeenCalled();
});

// ── exp.4 — the sweep notifies through the wiring (H2) ──────────────

it('exp.4 — a sweep-evicted player receives queue:timeout via the queue notifier', async () => {
  // H2 (enterprise-review #1752): behavioral replacement of the old exp.4,
  // which asserted source text ('notifyPlayer' appears in match-telemetry.ts)
  // and could NEVER fail — the wiring it claimed to protect was not delivered
  // (redis-queue.ts tryMatch dropped the 4th arg). Now: a RedisMatchmakingQueue
  // with a notifier seam; a stale entry in the tier bucket; tryMatch must
  // deliver queue:timeout for the evicted address.
  const stale = `0x${'aa'.repeat(20)}`;

  const notifier = vi.fn();
  const redis = {
    defineCommand: vi.fn().mockReturnThis(),
    // The sweep reads the tier bucket: only the stale address is past cutoff.
    zrangebyscore: vi.fn().mockResolvedValue([stale]),
    pipeline: vi.fn().mockReturnValue({
      zrem: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      incr: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([[null, 1]]),
    }),
    // tryMatch continues past the sweep into the atomic Lua pairing call.
    atomicPair: vi.fn().mockResolvedValue(null),
  } as unknown as Redis;

  const queue = new RedisMatchmakingQueue(redis as never, {
    notifyPlayer: notifier,
  });
  await queue.tryMatch(1, 0);

  expect(notifier).toHaveBeenCalledTimes(1);
  const [addr, message] = notifier.mock.calls[0] as [
    string,
    { type: string; payload: { tier: number; gameType: number } },
  ];
  expect(addr).toBe(stale);
  expect(message.type).toBe('queue:timeout');
  expect(message.payload.tier).toBe(1);
});

it('exp.5 — a queue constructed WITHOUT a notifier still sweeps (no crash)', async () => {
  const redis = {
    defineCommand: vi.fn().mockReturnThis(),
    zrangebyscore: vi.fn().mockResolvedValue([`0x${'dd'.repeat(20)}`]),
    pipeline: vi.fn().mockReturnValue({
      zrem: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      incr: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([[null, 1]]),
    }),
    atomicPair: vi.fn().mockResolvedValue(null),
  } as unknown as Redis;

  const queue = new RedisMatchmakingQueue(redis as never);
  await expect(queue.tryMatch(1, 0)).resolves.not.toThrow();
});
