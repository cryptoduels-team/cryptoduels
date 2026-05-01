/**
 * S2+S7: Balance validation before queueing — stress/edge tests.
 *
 * Players with insufficient vault balance should be rejected BEFORE
 * entering the matchmaking queue. This prevents:
 *   - Wasted gas on failed createDuel transactions
 *   - Both players losing their FIFO position
 *   - Terrible UX (matched → immediately cancelled)
 *
 * Strategy: fail-open on RPC errors (better to queue than block everyone).
 */

import { findMessageOrFail } from '@cryptoduels/shared/src/testing/find-message.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOT,
  COIN_FLIP,
  DICE,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
} from '../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../__tests__/factories/mock-ws.js';
import { handleJoinQueue } from '../ws/commands/join-queue.js';
import type { HandlerDeps } from '../ws/handlers.js';
import { cancelAllBotTimers, resetBotRecoveryState } from './bot.js';
import { MatchmakingQueue } from './queue.js';
import { cancelAllQueueTimeouts } from './queue-timeout.js';

// Tier IDs not in shared constants
const TIER_6 = 6; // Champion: 100 USDC = 100_000_000n

// ── Local alias ──────────────────────────────────────────────────────

const makeDeps = makeHandlerDeps;

// ── Tests ─────────────────────────────────────────────────────────────

describe('S2+S7: Balance validation before queueing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  it('S7.1 — player with 0 balance joining 100-USDC tier: rejected with INSUFFICIENT_BALANCE', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
          if (functionName === 'balances') return Promise.resolve(0n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as unknown as HandlerDeps['publicClient'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_6, gameType: COIN_FLIP }, deps);

    // Must be rejected
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe('INSUFFICIENT_BALANCE');

    // Must NOT be in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  it('S7.2 — player with exact tier amount: accepted', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
          // 100 USDC with 6 decimals = exactly Champion tier entry
          if (functionName === 'balances') return Promise.resolve(100_000_000n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as unknown as HandlerDeps['publicClient'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_6, gameType: COIN_FLIP }, deps);

    // Player IS in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined message sent
    const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
    expect(joined.payload.tier).toBe(TIER_6);
  });

  it('S7.3 — balance check RPC error: fail-open, player admitted with warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
          if (functionName === 'balances') return Promise.reject(new Error('RPC timeout'));
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as unknown as HandlerDeps['publicClient'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player IS in queue (fail-open)
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined sent
    findMessageOrFail(sentMessages(ws), 'queue:joined');

    // Warning logged (structured logger outputs via console.warn)
    expect(warnSpy).toHaveBeenCalled();
    const warnCall = warnSpy.mock.calls.find(
      (c) => typeof c[0] === 'string' && c[0].includes('balance_check_failed'),
    );
    expect(warnCall).toBeDefined();

    warnSpy.mockRestore();
  });

  it('S7.4 — balance check for tier 1 (1 USDC): player with 500000n (0.5 USDC) rejected', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
          // 0.5 USDC = 500_000n (less than 1 USDC = 1_000_000n for tier 1)
          if (functionName === 'balances') return Promise.resolve(500_000n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as unknown as HandlerDeps['publicClient'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Must be rejected
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe('INSUFFICIENT_BALANCE');

    // Must NOT be in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });
});

// ── S4: Double-match race guardrail ──────────────────────────────────

describe('S4: Double-match race guardrail', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S4.1 — Promise.all([tryMatch, tryMatch]) on queue of 2: exactly 1 match, 1 null', async () => {
    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    const [m1, m2] = await Promise.all([
      queue.tryMatch(TIER_1, COIN_FLIP),
      queue.tryMatch(TIER_1, COIN_FLIP),
    ]);

    const matches = [m1, m2].filter(Boolean);
    expect(matches).toHaveLength(1);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });

  it('S4.2 — 10 concurrent tryMatch on queue of 2: exactly 1 match', async () => {
    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    const results = await Promise.all(
      Array.from({ length: 10 }, () => queue.tryMatch(TIER_1, COIN_FLIP)),
    );

    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

// ── S8: Grace period + bot timer collision ──────────────────────────

describe('S8: Grace period + bot timer collision', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  it('S8.1 — player disconnects, bot timer fires during grace: bot does NOT match with disconnected player', async () => {
    // Setup: player joins queue, gets grace period disconnect
    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Disconnect with grace period (player removed from queues array, stored in gracePeriod map)
    await queue.removePlayer(PLAYER_A, true);

    // Grace-period player is "in queue" for reconnect purposes but NOT in the queue array
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // Bot joins the queue — simulates what happens when bot timer fires
    await queue.addPlayer(BOT, TIER_1, COIN_FLIP);

    // tryMatch should NOT pair bot with disconnected player
    // (grace period players are removed from queue array, only in gracePeriod map)
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).toBeNull(); // Bot alone in queue, disconnected player invisible
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1); // Bot still waiting
  });

  it('S8.2 — player reconnects after bot timer fired: bot and player are both in queue, match works', async () => {
    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Player disconnects (grace)
    await queue.removePlayer(PLAYER_A, true);

    // Bot timer fires — bot joins queue alone, no match
    await queue.addPlayer(BOT, TIER_1, COIN_FLIP);
    const noMatch = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(noMatch).toBeNull();

    // Player reconnects within grace period — re-added to queue
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Now both are in queue: tryMatch pairs them
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player1).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player2).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    const players = [match!.player1, match!.player2].sort();
    expect(players).toContain(PLAYER_A);
    expect(players).toContain(BOT);
  });
});

// ── S9: Mass disconnect stress ──────────────────────────────────────

describe('S9: Mass disconnect stress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S9.1 — 50 simultaneous disconnects: all grace timers created, no memory issues', async () => {
    const queue = new MatchmakingQueue();
    const players: `0x${string}`[] = [];
    for (let i = 0; i < 50; i++) {
      const addr = `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`;
      players.push(addr);
      await queue.addPlayer(addr, TIER_1, COIN_FLIP);
    }

    // Disconnect all 50 with grace period
    for (const addr of players) {
      await queue.removePlayer(addr, true);
    }

    // All 50 are in grace period (isInQueue === true)
    for (const addr of players) {
      expect(await queue.isInQueue(addr)).toBe(true);
    }

    // Queue array is empty (all in grace period)
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // Advance timers past grace period (15s default)
    vi.advanceTimersByTime(16_000);

    // All 50 fully removed (isInQueue === false)
    for (const addr of players) {
      expect(await queue.isInQueue(addr)).toBe(false);
    }

    // Queue clear works cleanly
    await queue.clear();
    expect(await queue.getTotalWaiting()).toBe(0);
  });

  it('S9.2 — 25 disconnect + 25 reconnect within grace: mixed scenario', async () => {
    const queue = new MatchmakingQueue();
    const players: `0x${string}`[] = [];
    for (let i = 0; i < 50; i++) {
      const addr = `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`;
      players.push(addr);
      await queue.addPlayer(addr, TIER_1, COIN_FLIP);
    }

    // Disconnect all 50
    for (const addr of players) {
      await queue.removePlayer(addr, true);
    }

    // Reconnect first 25 within grace period
    for (let i = 0; i < 25; i++) {
      // biome-ignore lint/style/noNonNullAssertion: test — index within bounds of players array
      await queue.addPlayer(players[i]!, TIER_1, COIN_FLIP);
    }

    // Advance past grace period (clears non-reconnected ones)
    vi.advanceTimersByTime(16_000);

    // First 25 still in queue, other 25 removed
    for (let i = 0; i < 25; i++) {
      // biome-ignore lint/style/noNonNullAssertion: test — index within bounds of players array
      expect(await queue.isInQueue(players[i]!)).toBe(true);
    }
    for (let i = 25; i < 50; i++) {
      // biome-ignore lint/style/noNonNullAssertion: test — index within bounds of players array
      expect(await queue.isInQueue(players[i]!)).toBe(false);
    }

    // Queue depth = 25
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(25);
  });
});

// ── S10: Bot wallet exhaustion — max wait timeout ───────────────────

describe('S10: Max queue wait timeout', () => {
  beforeEach(() => {
    cancelAllQueueTimeouts();
    cancelAllBotTimers();
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    cancelAllQueueTimeouts();
    vi.useRealTimers();
  });

  it('S10.1 — bot has 0 balance: player receives queue:timeout after maxQueueWaitMs', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi
          .fn()
          .mockImplementation(
            ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
              if (functionName === 'balances') {
                const addr = (args?.[0] as string)?.toLowerCase();
                if (addr === BOT.toLowerCase()) return Promise.resolve(0n);
                return Promise.resolve(100_000_000n);
              }
              if (functionName === 'inDuel') return Promise.resolve(false);
              return Promise.resolve(0n);
            },
          ),
      } as unknown as HandlerDeps['publicClient'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // Bot timer fires — bot has 0 balance, returns silently
    await vi.advanceTimersByTimeAsync(deps.config.botMatchDelayMs + 100);
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // Max wait timeout fires (60s total from join)
    await vi.advanceTimersByTimeAsync(60_000);
    // Allow async callback to settle
    await vi.advanceTimersByTimeAsync(100);

    // Player removed from queue and notified
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
    const timeout = findSent(ws, 'queue:timeout');
    expect(timeout).toBeDefined();
  });

  it('S10.2 — player matched before timeout: no timeout message sent', async () => {
    const deps = makeDeps();
    const wsA = makeWs(PLAYER_A);
    const wsB = makeWs(PLAYER_B);

    await handleJoinQueue(wsA, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Both matched immediately
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
    expect(deps.duelCreator.createDuel).toHaveBeenCalled();

    // Advance past timeout — no timeout message
    await vi.advanceTimersByTimeAsync(70_000);
    expect(findSent(wsA, 'queue:timeout')).toBeUndefined();
    expect(findSent(wsB, 'queue:timeout')).toBeUndefined();
  });

  it('S10.3 — player leaves queue before timeout: no timeout message sent', async () => {
    const deps = makeDeps();
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player manually leaves
    const { handleLeaveQueue } = await import('../ws/commands/leave-queue.js');
    await handleLeaveQueue(ws, deps);

    // Advance past timeout — no timeout fires
    await vi.advanceTimersByTimeAsync(70_000);
    expect(findSent(ws, 'queue:timeout')).toBeUndefined();
  });

  it('S10.4 — timeout fires but player already left (race): safe no-op', async () => {
    const deps = makeDeps();
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Simulate player leaving via direct queue manipulation (race)
    await deps.matchmaking.removePlayer(PLAYER_A);

    // Timeout fires — getPlayerQueueInfo returns null, no-op
    await vi.advanceTimersByTimeAsync(70_000);
    expect(findSent(ws, 'queue:timeout')).toBeUndefined();
  });
});

// ── S14: Grace period + re-add race ─────────────────────────────────

describe('S14: Grace period re-add race window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S14.1 — disconnect from gameType=0, rejoin gameType=1 within grace: handled correctly', async () => {
    const queue = new MatchmakingQueue();

    // Player in coinflip queue
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);

    // Disconnect (grace)
    await queue.removePlayer(PLAYER_A, true);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true); // In grace
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // Rejoin for dice (different gameType) — grace entry for coinflip should be cleared
    const result = await queue.addPlayer(PLAYER_A, TIER_1, DICE);
    expect(result.success).toBe(true);

    // Player should be in dice queue only
    expect(await queue.queueDepth(TIER_1, DICE)).toBe(1);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // No duplicate entries
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // Advance past grace period — should have no effect (grace was cleared on rejoin)
    vi.advanceTimersByTime(16_000);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);
    expect(await queue.queueDepth(TIER_1, DICE)).toBe(1);
  });
});

// ── GAP-D: clear() and clearDuel semantics ──────────────────────────
//
// Spec contract:
// 1. `clear()` is a full reset (shutdown/test helper). After `clear()`,
//    the queue is tabula rasa — players are free to re-add themselves.
// 2. `clearDuel(player)` releases a single player from inDuel. A match
//    is symmetric: if both players of a pair exist and one is cleared,
//    the queue's `getTotalInDuel()` accounting must remain consistent
//    (never an odd number left in limbo by a single call path).

describe('GAP-D: clear() and clearDuel semantics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('CONC.1: after clear(), re-addPlayer succeeds — clear() is a full reset, players are free again', async () => {
    // Spec: `clear()` is an unconditional reset. There is no residual
    // "in-flight" guard after clear() because clear() is the opposite of
    // that — it wipes every piece of state including inDuel. A caller
    // that both matches players AND then calls clear() has declared the
    // queue empty, so subsequent addPlayer calls must succeed.
    //
    // The invariant that protects against double-matching a live duel
    // is expressed by clearDuel (per-player) + not calling clear() while
    // duels are in-flight. That is enforced at the orchestration layer,
    // not inside the queue itself.

    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    // Match them — both are now "in duel"
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    expect(await queue.isInDuel(PLAYER_A)).toBe(true);
    expect(await queue.isInDuel(PLAYER_B)).toBe(true);

    // Full reset (shutdown/cleanup)
    await queue.clear();

    // Both the queue and inDuel are wiped
    expect(await queue.isInDuel(PLAYER_A)).toBe(false);
    expect(await queue.isInDuel(PLAYER_B)).toBe(false);
    expect(await queue.getTotalInDuel()).toBe(0);

    // Player can re-enter the queue without being flagged as ALREADY_IN_DUEL
    const reAdd = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(reAdd.success).toBe(true);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);
  });

  it('CONC.2: addPlayer rejects a player that is still in an active duel (no clear() called)', async () => {
    // The DOUBLE-MATCH protection lives in clearDuel, not clear().
    // Scenario: tryMatch pairs two players. Without calling clearDuel or
    // clear(), a second addPlayer for the same player must return
    // `{success: false, errorCode: 'ALREADY_IN_DUEL'}`.

    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    expect(await queue.isInDuel(PLAYER_A)).toBe(true);

    const reAdd = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(reAdd.success).toBe(false);
    if (!reAdd.success) {
      expect(reAdd.errorCode).toBe('ALREADY_IN_DUEL');
    }
  });

  it('CONC.3: clearDuel is symmetric — clearing one player of a pair leaves getTotalInDuel consistent (never odd)', async () => {
    // Spec: a match is symmetric. The queue must not expose an odd
    // getTotalInDuel() after calling clearDuel on a single player of a
    // matched pair. Either clearDuel releases both sides of the pair,
    // or getTotalInDuel filters orphaned entries. The implementation is
    // free to choose — the observable guarantee is "never 1".

    const queue = new MatchmakingQueue();
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    expect(await queue.getTotalInDuel()).toBe(2);

    // Clear one player of the pair
    await queue.clearDuel(PLAYER_A);

    const totalInDuel = await queue.getTotalInDuel();

    // Invariant: getTotalInDuel is always even (0 or 2), never 1.
    expect(totalInDuel % 2).toBe(0);
    expect(totalInDuel).not.toBe(1);
  });
});
