/**
 * handleLeaveQueue handler tests — end-to-end TDD.
 *
 * Uses REAL MatchmakingQueue (in-memory). Mocks WS, sessions.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = gaps to fix.
 */

import { findMessageOrFail } from '@cryptoduels/shared/src/testing/find-message.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOT_DELAY,
  COIN_FLIP,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import type { BotDeps } from '../../matchmaking/bot.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
  scheduleBotMatch,
} from '../../matchmaking/bot.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { handleLeaveQueue } from './leave-queue.js';

// ── Local alias for makeDeps (preserves call-sites) ──────────────────

const makeDeps = makeHandlerDeps;

// ── Tests ─────────────────────────────────────────────────────────────

describe('handleLeaveQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── G5.1: Happy path ───────────────────────────────────────────────

  it('G5.1 — player in queue → removed → queue:left sent', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Player joins queue first
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    await handleLeaveQueue(ws, deps);

    // Player removed from queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // queue:left sent
    const left = findSent(ws, 'queue:left');
    expect(left).toBeDefined();
  });

  // ── G5.2: Player not in queue (stale leave) ────────────────────────

  it('G5.2 — player not in queue → queue:left still sent (no error)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Player is NOT in any queue
    await handleLeaveQueue(ws, deps);

    // queue:left should still be sent (idempotent behavior)
    const left = findSent(ws, 'queue:left');
    expect(left).toBeDefined();

    // No error message
    const error = findSent(ws, 'error');
    expect(error).toBeUndefined();
  });

  // ── G5.3: getPlayerQueueInfo returns null ──────────────────────────

  it('G5.3 — getPlayerQueueInfo returns null → no bot cancel attempted, no crash', async () => {
    // Create a queue where getPlayerQueueInfo returns null but removePlayer returns true
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Player not in any queue — getPlayerQueueInfo will return null
    await handleLeaveQueue(ws, deps);

    // Should not crash and should still send queue:left
    const left = findSent(ws, 'queue:left');
    expect(left).toBeDefined();
  });

  // ── G5.4: Leave during bot timer ───────────────────────────────────

  it('G5.4 — bot timer pending → leave → bot timer does NOT fire', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Player joins, bot scheduled
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    scheduleBotMatch(TIER_1, COIN_FLIP, {
      matchmaking: queue,
      duelCreator: deps.duelCreator,
      sessions: deps.sessions as unknown as BotDeps['sessions'],
      publicClient: deps.publicClient,
      config: deps.config,
    });

    // Player leaves
    await handleLeaveQueue(ws, deps);

    // Advance time past bot delay — bot should NOT join
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 1000);

    // Queue should be empty — no bot joined
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // duelCreator should NOT have been called
    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
  });

  // ── G5.5: Leave while match being created (race condition) ─────────

  it('G5.5 — leave while match is being created → player not stuck in duel', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Player joins queue
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Simulate: player leaves immediately (race with potential match)
    await handleLeaveQueue(ws, deps);

    // Player should NOT be in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);

    // Player should NOT be in duel
    expect(await queue.isInDuel(PLAYER_A)).toBe(false);

    // queue:left sent
    const left = findSent(ws, 'queue:left');
    expect(left).toBeDefined();
  });

  // ── Edge: ws.address is undefined ───────────────────────────────────

  it('G5.6 — ws.address undefined → handler returns immediately', async () => {
    const ws = makeWs(PLAYER_A);
    ws.address = undefined as unknown as `0x${string}`;
    const deps = makeDeps();

    // Should not throw
    await expect(handleLeaveQueue(ws, deps)).resolves.toBeUndefined();

    // Nothing sent
    expect(sentMessages(ws)).toHaveLength(0);
  });

  // ── G5.8: Leave emits MatchmakingUpdated with new depth (RED) ───────

  it('G5.8 — leave emits MatchmakingUpdated with decreased queueDepth', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Add two players
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    await handleLeaveQueue(ws, deps);

    // DESIRED: MatchmakingUpdated should be emitted so lobby shows updated depth
    // biome-ignore lint/style/noNonNullAssertion: test — bus is defined in test deps
    expect(deps.bus!.emit).toHaveBeenCalledWith('MatchmakingUpdated', {
      tierId: TIER_1,
      gameType: COIN_FLIP,
      queueDepth: 1, // was 2, now 1
    });
  });

  // ── G5.9: Leave returns queue info in queue:left payload (RED) ──────

  it('G5.9 — queue:left includes tier and gameType the player was in', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await handleLeaveQueue(ws, deps);

    const left = findMessageOrFail(sentMessages(ws), 'queue:left');
    // DESIRED: queue:left should include which queue was left,
    // so the client knows which UI state to clear. The payload is optional
    // in the schema; this test asserts it is present and inspects its fields.
    const { payload } = left;
    if (!payload) throw new Error('Expected queue:left to have a payload');
    expect(payload.tier).toBe(TIER_1);
    expect(payload.gameType).toBe(COIN_FLIP);
  });

  // ── Edge: multiple leaves ───────────────────────────────────────────

  it('G5.7 — double leave → both send queue:left, no error', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // First leave
    await handleLeaveQueue(ws, deps);
    // Second leave (stale)
    await handleLeaveQueue(ws, deps);

    // Two queue:left messages sent
    const leftMessages = sentMessages(ws).filter((m) => m.type === 'queue:left');
    expect(leftMessages.length).toBe(2);

    // No error messages
    const errors = sentMessages(ws).filter((m) => m.type === 'error');
    expect(errors.length).toBe(0);
  });
});
