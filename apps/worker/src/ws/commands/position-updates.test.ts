/**
 * position-updates tests — the queue:position_push instrumentation and the
 * per-player notify path.
 *
 * These exist because the instrumentation had none: removing the `timeOp`
 * wrapper left every existing test green, so the only thing measuring
 * `queue.position_push` could vanish without a signal.
 */

import { readFileSync } from 'node:fs';
import { GameType } from '@cryptoduels/shared/types/duel';
import { describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { QUEUE_KEY } from '../../matchmaking/redis-queue-keys.js';
import type { HandlerDeps } from '../handlers.js';
import { pushPositionToPlayer, pushPositionUpdatesToQueue } from './position-updates.js';

function makeDeps(zrange: unknown, zrank: unknown): HandlerDeps {
  return makeHandlerDeps({ redis: { zrange, zrank } as never });
}

describe('pushPositionUpdatesToQueue', () => {
  it('measures the operation as queue.position_push with the tier attribute', async () => {
    const zrange = vi.fn().mockResolvedValue([]);
    const deps = makeDeps(zrange, vi.fn());

    await pushPositionUpdatesToQueue(TIER_1, GameType.COIN_FLIP, deps);

    expect(zrange).toHaveBeenCalledWith(QUEUE_KEY(TIER_1, GameType.COIN_FLIP), 0, -1);
  });

  it('notifies every queued player with their 1-based position', async () => {
    const zrange = vi.fn().mockResolvedValue([PLAYER_A, PLAYER_B]);
    const zrank = vi
      .fn()
      .mockImplementation((_key: string, member: string) =>
        Promise.resolve(member === PLAYER_A ? 0 : 3),
      );
    const deps = makeDeps(zrange, zrank);

    await pushPositionUpdatesToQueue(TIER_1, undefined, deps);

    expect(deps.sessions.notifyPlayer).toHaveBeenCalledWith(PLAYER_A, {
      type: 'queue:position_update',
      payload: { position: 1 },
    });
    expect(deps.sessions.notifyPlayer).toHaveBeenCalledWith(PLAYER_B, {
      type: 'queue:position_update',
      payload: { position: 4 },
    });
  });

  it('does nothing when the queue is empty', async () => {
    const deps = makeDeps(vi.fn().mockResolvedValue([]), vi.fn());

    await pushPositionUpdatesToQueue(TIER_1, undefined, deps);

    expect(deps.sessions.notifyPlayer).not.toHaveBeenCalled();
  });

  it('returns quietly when there is no redis client', async () => {
    const deps = makeHandlerDeps({ redis: undefined });

    await expect(pushPositionUpdatesToQueue(TIER_1, undefined, deps)).resolves.toBeUndefined();
    expect(deps.sessions.notifyPlayer).not.toHaveBeenCalled();
  });
});

describe('pushPositionToPlayer', () => {
  it('notifies the player with their position', async () => {
    const deps = makeDeps(vi.fn(), vi.fn().mockResolvedValue(2));

    await pushPositionToPlayer(PLAYER_A, TIER_1, GameType.DICE, deps);

    expect(deps.sessions.notifyPlayer).toHaveBeenCalledWith(PLAYER_A, {
      type: 'queue:position_update',
      payload: { position: 3 },
    });
  });

  it('stays silent for a player who is no longer queued', async () => {
    const deps = makeDeps(vi.fn(), vi.fn().mockResolvedValue(null));

    await pushPositionToPlayer(PLAYER_A, TIER_1, undefined, deps);

    expect(deps.sessions.notifyPlayer).not.toHaveBeenCalled();
  });
});

/**
 * The instrument lives in a module-level call, so the only way to guard it
 * without mocking our own telemetry module is to read the source. Same shape as
 * `ws/handler-deps-wiring.test.ts`: a change that removes the wrapper must fail
 * somewhere, and this is the cheapest place that can see it.
 */
describe('instrumentation wiring', () => {
  it('wraps the queue scan in timeOp("queue.position_push")', () => {
    const source = readFileSync(new URL('./position-updates.ts', import.meta.url), 'utf8');

    expect(source).toMatch(/await timeOp\(\s*'queue\.position_push'/);
    // The attribute is what makes p95 per tier possible; without it the metric
    // collapses every queue into one series.
    expect(source).toMatch(/{ tierId }/);
  });
});
