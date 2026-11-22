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
