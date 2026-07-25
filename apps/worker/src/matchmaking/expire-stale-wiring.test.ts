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
  const redisQueueSource = fs.readFileSync(
    'Z:/DEV/cryptoduels/apps/worker/src/matchmaking/redis-queue.ts',
    'utf8',
  );

  // The function itself exists — verify it's exported from queue-timeout
  const queueTimeoutSource = fs.readFileSync(
    'Z:/DEV/cryptoduels/apps/worker/src/matchmaking/queue-timeout.ts',
    'utf8',
  );
  expect(queueTimeoutSource.includes('export async function expireStaleQueueEntries')).toBe(true);

  // Post-fix: redis-queue.ts should import and call expireStaleQueueEntries
  expect(redisQueueSource).toContain('expireStaleQueueEntries');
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
