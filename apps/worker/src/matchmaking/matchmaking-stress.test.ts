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

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleJoinQueue } from '../ws/commands/join-queue.js';
import { MatchmakingQueue } from './queue.js';
import { cancelAllBotTimers, resetBotRecoveryState } from './bot.js';
import { cancelAllQueueTimeouts } from './queue-timeout.js';
import { DuelStateManager } from '../duels/state.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { HandlerDeps } from '../ws/handlers.js';
import type { AuthenticatedWebSocket } from '../ws/types.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;

const COIN_FLIP: GameType = GT.COIN_FLIP;

// Tier IDs from shared/constants/tiers.ts
const TIER_1 = 1; // Nano: 1 USDC = 1_000_000n
const TIER_6 = 6; // Champion: 100 USDC = 100_000_000n

// ── Mock factories (same pattern as join-queue.test.ts) ──────────────

function makeWs(address: `0x${string}` = PLAYER_A): AuthenticatedWebSocket {
  const sent: any[] = [];
  return {
    address,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    readyState: 1,
    send: vi.fn((data: string) => {
      sent.push(JSON.parse(data));
    }),
    _sent: sent,
  } as unknown as AuthenticatedWebSocket;
}

function sentMessages(ws: AuthenticatedWebSocket): any[] {
  return (ws as any)._sent;
}

function findSent(ws: AuthenticatedWebSocket, type: string): any | undefined {
  return sentMessages(ws).find((m: any) => m.type === type);
}

function makeDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
      getWs: vi.fn(),
    } as any,
    siweVerifier: {} as any,
    duelState: overrides?.duelState ?? new DuelStateManager(),
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: 5_000,
      maxQueueWaitMs: 60_000,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: any) => {
        if (functionName === 'balances') return Promise.resolve(100_000_000n);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as any,
    bus: { emit: vi.fn() } as any,
    playerMutex: undefined,
    ...overrides,
  };
}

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
        readContract: vi.fn().mockImplementation(({ functionName }: any) => {
          if (functionName === 'balances') return Promise.resolve(0n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_6, gameType: COIN_FLIP }, deps);

    // Must be rejected
    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('INSUFFICIENT_BALANCE');

    // Must NOT be in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  it('S7.2 — player with exact tier amount: accepted', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: any) => {
          // 100 USDC with 6 decimals = exactly Champion tier entry
          if (functionName === 'balances') return Promise.resolve(100_000_000n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_6, gameType: COIN_FLIP }, deps);

    // Player IS in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined message sent
    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();
    expect(joined.payload.tier).toBe(TIER_6);
  });

  it('S7.3 — balance check RPC error: fail-open, player admitted with warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: any) => {
          if (functionName === 'balances') return Promise.reject(new Error('RPC timeout'));
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player IS in queue (fail-open)
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined sent
    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();

    // Warning logged (structured logger outputs via console.warn)
    expect(warnSpy).toHaveBeenCalled();
    const warnCall = warnSpy.mock.calls.find((c) =>
      typeof c[0] === 'string' && c[0].includes('balance_check_failed'),
    );
    expect(warnCall).toBeDefined();

    warnSpy.mockRestore();
  });

  it('S7.4 — balance check for tier 1 (1 USDC): player with 500000n (0.5 USDC) rejected', async () => {
    const deps = makeDeps({
      publicClient: {
        readContract: vi.fn().mockImplementation(({ functionName }: any) => {
          // 0.5 USDC = 500_000n (less than 1 USDC = 1_000_000n for tier 1)
          if (functionName === 'balances') return Promise.resolve(500_000n);
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Must be rejected
    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('INSUFFICIENT_BALANCE');

    // Must NOT be in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });
});

// ── S4: Double-match race guardrail ──────────────────────────────────

const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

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
    expect(match!.player1).toBeDefined();
    expect(match!.player2).toBeDefined();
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
      await queue.addPlayer(players[i]!, TIER_1, COIN_FLIP);
    }

    // Advance past grace period (clears non-reconnected ones)
    vi.advanceTimersByTime(16_000);

    // First 25 still in queue, other 25 removed
    for (let i = 0; i < 25; i++) {
      expect(await queue.isInQueue(players[i]!)).toBe(true);
    }
    for (let i = 25; i < 50; i++) {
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
        readContract: vi.fn().mockImplementation(({ functionName, args }: any) => {
          if (functionName === 'balances') {
            const addr = (args?.[0] as string)?.toLowerCase();
            if (addr === BOT.toLowerCase()) return Promise.resolve(0n);
            return Promise.resolve(100_000_000n);
          }
          if (functionName === 'inDuel') return Promise.resolve(false);
          return Promise.resolve(0n);
        }),
      } as any,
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

const DICE: GameType = GT.DICE;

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
