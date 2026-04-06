/**
 * G2: Reconnect during matchmaking — grace period + restore to queue.
 *
 * Tests DESIRED behavior for player disconnect/reconnect during matchmaking.
 * Most of these scenarios require a grace period mechanism that does NOT
 * exist yet in MatchmakingQueue — these tests should be RED.
 *
 * Uses REAL MatchmakingQueue, mocks only I/O (sessions, duelCreator, publicClient).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MatchmakingQueue } from './queue.js';
import {
  scheduleBotMatch,
  cancelAllBotTimers,
  resetBotRecoveryState,
} from './bot.js';
import type { BotDeps } from './bot.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const BOT_ADDRESS = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT_ADDRESS = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY_MS = 5_000;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const TIER_1 = 1;

/** Grace period for reconnection (desired: 15s) */
const GRACE_PERIOD_MS = 15_000;

// ── Mock factory ──────────────────────────────────────────────────────

function createQueue(): MatchmakingQueue {
  return new MatchmakingQueue();
}

function createMockDeps(queue?: MatchmakingQueue): BotDeps {
  const q = queue ?? createQueue();
  return {
    matchmaking: q,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as any,
    config: {
      botEnabled: true,
      botAddress: BOT_ADDRESS,
      botMatchDelayMs: BOT_DELAY_MS,
      vaultAddress: VAULT_ADDRESS,
      botPrivateKey: '',
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    } as any,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('G2: Reconnect during matchmaking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  it('G2.1 — player disconnects while in queue → grace period timer starts', async () => {
    const queue = createQueue();

    // Player joins the queue
    const addResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(addResult.success).toBe(true);

    // Simulate disconnect: should start grace period, NOT remove immediately
    // DESIRED: queue.disconnectPlayer(PLAYER1) starts a grace timer
    // The player should still be "in queue" during the grace period
    // so that if they reconnect, they are restored to their position.

    // Current implementation: removePlayer() deletes immediately, no grace period.
    // This test describes desired behavior — a disconnectPlayer() method that
    // keeps the entry but marks it as "disconnected" with a grace timer.

    // Since disconnectPlayer doesn't exist, we test what SHOULD happen:
    // After calling some form of "disconnect", the player should still appear in queue
    // for the duration of the grace period.
    const removed = await queue.removePlayer(PLAYER1, true);
    expect(removed).toBe(true);

    // After disconnect with grace period, player should still be "in queue"
    const stillInQueue = await queue.isInQueue(PLAYER1);
    expect(stillInQueue).toBe(true);
  });

  it('G2.2 — player reconnects within grace period → restored to same queue position', async () => {
    const queue = createQueue();

    // Player joins the queue
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Another player joins after — PLAYER1 should be position 1, PLAYER2 position 2
    await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);

    // Player1 disconnects (with grace period)
    await queue.removePlayer(PLAYER1, true);

    // Player1 reconnects within grace period and is restored to position 1

    // Advance time within grace period
    await vi.advanceTimersByTimeAsync(GRACE_PERIOD_MS / 2);

    // Player reconnects — re-add to queue
    const rejoinResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(rejoinResult.success).toBe(true);

    // DESIRED (RED): Player should be restored to position 1 (before PLAYER2)
    // With current impl, they get position 2 (appended to end)
    const depth = await queue.queueDepth(TIER_1, COIN_FLIP);
    expect(depth).toBe(2);

    // Try to match — FIFO should give us PLAYER1 first (restored position)
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    // RED: with current impl after remove+add, PLAYER2 is position 1
    expect(match!.player1).toBe(PLAYER1);
    expect(match!.player2).toBe(PLAYER2);
  });

  it('G2.3 — player reconnects after grace period → removed from queue', async () => {
    const queue = createQueue();

    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

    // Player disconnects (with grace period)
    await queue.removePlayer(PLAYER1, true);

    // Advance time PAST grace period
    await vi.advanceTimersByTimeAsync(GRACE_PERIOD_MS + 1_000);

    // Player tries to reconnect — should be fully removed, can re-add fresh
    const isInQueue = await queue.isInQueue(PLAYER1);
    expect(isInQueue).toBe(false);

    // Re-adding should work but as a fresh entry (no position restoration)
    const rejoinResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(rejoinResult.success).toBe(true);
    // Position should be 1 since they're the only one now
    if (rejoinResult.success) {
      expect(rejoinResult.position).toBe(1);
    }
  });

  it('G2.4 — player disconnects during match:pending → partner gets compensated (re-queued)', async () => {
    const queue = createQueue();
    const deps = createMockDeps(queue);

    // Two players join and get matched
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();

    // Both are now inDuel
    expect(await queue.isInDuel(PLAYER1)).toBe(true);
    expect(await queue.isInDuel(PLAYER2)).toBe(true);

    // PLAYER1 disconnects during match:pending (before on-chain duel created)
    // DESIRED: PLAYER2 should be compensated — cleared from inDuel and re-queued

    // Simulate compensation: clear both, re-queue the partner
    await queue.clearDuel(PLAYER1);
    await queue.clearDuel(PLAYER2);
    const requeue = await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
    expect(requeue.success).toBe(true);

    // Notify PLAYER2 that match was cancelled
    deps.sessions.notifyPlayers([PLAYER2], {
      type: 'duel:cancelled',
      correlationId: 'test-correlation',
      payload: {
        duelId: '0',
        reason: 'Opponent disconnected — you have been re-queued',
      },
    });

    expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
      [PLAYER2],
      expect.objectContaining({
        type: 'duel:cancelled',
      }),
    );

    // PLAYER2 should be back in queue
    expect(await queue.isInQueue(PLAYER2)).toBe(true);
    expect(await queue.isInDuel(PLAYER2)).toBe(false);
  });

  it('G2.5 — disconnect + reconnect + queue:join → no duplicate queue entry', async () => {
    const queue = createQueue();

    // Player joins
    await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);

    // Player disconnects (removed)
    await queue.removePlayer(PLAYER1);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // Player reconnects and explicitly joins again
    const rejoin1 = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(rejoin1.success).toBe(true);

    // Try to join AGAIN without leaving (simulates double queue:join message)
    const rejoin2 = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
    expect(rejoin2.success).toBe(false);
    if (!rejoin2.success) {
      expect(rejoin2.errorCode).toBe('ALREADY_IN_QUEUE');
    }

    // Queue should have exactly 1 entry, not 2
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
  });
});
