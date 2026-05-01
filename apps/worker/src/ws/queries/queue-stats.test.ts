/**
 * handleQueueStats query tests.
 *
 * Covers: correct stats aggregation and sendMessage call with proper type.
 */

import { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleQueueStats } from './queue-stats.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../handlers.js', () => ({
  sendMessage: vi.fn(),
}));

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { sendMessage } from '../handlers.js';

// ── Helpers ────────────────────────────────────────────────────────────

function createMockDeps(
  overrides: Partial<{
    queueDepth: number;
    totalWaiting: number;
    totalInDuel: number;
    onlineCount: number;
  }> = {},
) {
  return {
    matchmaking: {
      queueDepth: vi.fn().mockResolvedValue(overrides.queueDepth ?? 4),
      getTotalWaiting: vi.fn().mockResolvedValue(overrides.totalWaiting ?? 10),
      getTotalInDuel: vi.fn().mockResolvedValue(overrides.totalInDuel ?? 6),
    },
    sessions: {
      onlineCount: overrides.onlineCount ?? 20,
    },
  } as unknown as import('../handlers.js').HandlerDeps;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('handleQueueStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns stats with correct tier, gameType, queueDepth, totalWaiting, totalInDuel, online', async () => {
    const ws = {} as unknown as import('../types.js').AuthenticatedWebSocket;
    const deps = createMockDeps({
      queueDepth: 3,
      totalWaiting: 8,
      totalInDuel: 4,
      onlineCount: 15,
    });
    const payload = { tier: 1, gameType: GameType.COIN_FLIP };

    await handleQueueStats(ws, payload, deps);

    expect(deps.matchmaking.queueDepth).toHaveBeenCalledWith(1, GameType.COIN_FLIP);
    expect(deps.matchmaking.getTotalWaiting).toHaveBeenCalled();
    expect(deps.matchmaking.getTotalInDuel).toHaveBeenCalled();

    expect(sendMessage).toHaveBeenCalledWith(ws, {
      type: 'matchmaking:stats',
      payload: {
        tier: 1,
        gameType: GameType.COIN_FLIP,
        queueDepth: 3,
        totalWaiting: 8,
        totalInDuel: 4,
        online: 15,
      },
    });
  });

  it('calls sendMessage with correct type matchmaking:stats', async () => {
    const ws = {} as unknown as import('../types.js').AuthenticatedWebSocket;
    const deps = createMockDeps();
    const payload = { tier: 2, gameType: GameType.DICE };

    await handleQueueStats(ws, payload, deps);

    expect(sendMessage).toHaveBeenCalledOnce();
    const call = (sendMessage as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[1].type).toBe('matchmaking:stats');
  });
});
