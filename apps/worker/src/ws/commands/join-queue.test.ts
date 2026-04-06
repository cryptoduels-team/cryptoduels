/**
 * handleJoinQueue handler tests — end-to-end TDD.
 *
 * Uses REAL MatchmakingQueue (in-memory). Mocks WS, sessions, duelCreator,
 * publicClient, playerMutex, duelState, bus.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = gaps to fix.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleJoinQueue } from './join-queue.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { cancelAllBotTimers, resetBotRecoveryState } from '../../matchmaking/bot.js';
import { DuelStateManager } from '../../duels/state.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { HandlerDeps } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY = 5_000;

const TIER_1 = 1;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const DICE: GameType = GT.DICE;

// ── Mock factories ────────────────────────────────────────────────────

function makeWs(address: `0x${string}` = PLAYER_A): AuthenticatedWebSocket {
  const sent: any[] = [];
  return {
    address,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    readyState: 1, // WebSocket.OPEN
    send: vi.fn((data: string) => {
      sent.push(JSON.parse(data));
    }),
    // Track sent messages for assertions
    _sent: sent,
  } as unknown as AuthenticatedWebSocket;
}

/** Parse all messages sent to a mock WS */
function sentMessages(ws: AuthenticatedWebSocket): any[] {
  return (ws as any)._sent;
}

/** Find first sent message by type */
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
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: any) => {
        if (functionName === 'balances') return Promise.resolve(100_000000n);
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

describe('handleJoinQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── G4.1: Happy path ────────────────────────────────────────────────

  it('G4.1 — valid tier + gameType → player added, queue:joined sent, bot scheduled', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player is in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined message sent
    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();
    expect(joined.payload.tier).toBe(TIER_1);
    expect(joined.payload.gameType).toBe(COIN_FLIP);
    expect(joined.payload.position).toBe(1);

    // MatchmakingUpdated event emitted on bus
    expect(deps.bus!.emit).toHaveBeenCalledWith(
      'MatchmakingUpdated',
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
  });

  // ── G4.2: Match found on join ───────────────────────────────────────

  it('G4.2 — 2nd player joins → tryMatch finds pair → createDuelSaga called', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });

    // Player A joins first
    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player B joins — should trigger match
    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Both players should be matched and duelCreator called
    expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
      PLAYER_A,
      PLAYER_B,
      COIN_FLIP,
      TIER_1,
    );

    // match:pending should have been sent via sessions.notifyPlayers
    expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
      [PLAYER_A, PLAYER_B],
      expect.objectContaining({ type: 'match:pending' }),
    );
  });

  // ── G4.3: Invalid tier ──────────────────────────────────────────────

  it('G4.3 — tier=99 → INVALID_TIER error sent, player NOT in queue', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: 99, gameType: COIN_FLIP }, deps);

    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('INVALID_TIER');

    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.4: Invalid gameType ──────────────────────────────────────────

  it('G4.4 — gameType=99 → CHOICE_INVALID error sent', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: TIER_1, gameType: 99 }, deps);

    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('CHOICE_INVALID');

    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.5: No gameType provided ──────────────────────────────────────

  it('G4.5 — no gameType → random instant game assigned (0, 1, or 2)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: TIER_1 }, deps);

    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();
    // Must be one of the instant game types
    expect([GT.COIN_FLIP, GT.DICE, GT.HIGHER_LOWER]).toContain(joined.payload.gameType);
  });

  // ── G4.6: ALREADY_IN_QUEUE auto-leave ───────────────────────────────

  it('G4.6 — player in queue for COIN_FLIP, joins DICE → old queue left, new queue joined', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // First join: COIN_FLIP
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // Second join: DICE — should auto-leave old queue
    await handleJoinQueue(ws, { tier: TIER_1, gameType: DICE }, deps);

    // Should be in queue (new one)
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // Old queue should be empty
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);

    // New queue has the player
    expect(await queue.queueDepth(TIER_1, DICE)).toBe(1);

    // queue:joined sent for the new game
    const joinedMessages = sentMessages(ws).filter((m: any) => m.type === 'queue:joined');
    expect(joinedMessages.length).toBe(2);
    expect(joinedMessages[1].payload.gameType).toBe(DICE);
  });

  // ── G4.7: ALREADY_IN_DUEL stale recovery ───────────────────────────

  it('G4.7 — stale inDuel (on-chain false) → clearDuel → retry succeeds', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const deps = makeDeps({ matchmaking: queue, duelState });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state artificially
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);
    // Now PLAYER_A is inDuel in the queue

    // On-chain says NOT inDuel (stale), balance is sufficient
    (deps.publicClient.readContract as any).mockImplementation(({ functionName }: any) => {
      if (functionName === 'inDuel') return Promise.resolve(false);
      if (functionName === 'balances') return Promise.resolve(100_000000n);
      return Promise.resolve(0n);
    });

    // Try to join — should detect stale, clear, and re-join
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player should now be in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined should have been sent
    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();
  });

  // ── G4.8: ALREADY_IN_DUEL real ─────────────────────────────────────

  it('G4.8 — player genuinely in duel (on-chain true) → error sent', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Put player in duel
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    // On-chain confirms inDuel, balance is sufficient
    (deps.publicClient.readContract as any).mockImplementation(({ functionName }: any) => {
      if (functionName === 'inDuel') return Promise.resolve(true);
      if (functionName === 'balances') return Promise.resolve(100_000000n);
      return Promise.resolve(0n);
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: DICE }, deps);

    // Should get error — player is legitimately in duel
    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('ALREADY_IN_DUEL');

    // Player should NOT be in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.9: Mutex rate limited ────────────────────────────────────────

  it('G4.9 — playerMutex cannot acquire → RATE_LIMITED error', async () => {
    const deps = makeDeps({
      playerMutex: {
        acquire: vi.fn().mockResolvedValue(null), // Cannot acquire
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('RATE_LIMITED');

    // Player NOT in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.9b: Mutex acquires and releases ──────────────────────────────

  it('G4.9b — playerMutex acquires → release called after handler completes', async () => {
    const releaseFn = vi.fn().mockResolvedValue(undefined);
    const deps = makeDeps({
      playerMutex: {
        acquire: vi.fn().mockResolvedValue(releaseFn),
      } as any,
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Mutex was acquired and released
    expect(deps.playerMutex!.acquire).toHaveBeenCalledWith(PLAYER_A);
    expect(releaseFn).toHaveBeenCalledOnce();

    // Player should be in queue (normal flow)
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);
  });

  // ── G4.10: Match found but createDuelSaga fails ─────────────────────

  it('G4.10 — match found but createDuel fails → compensation re-queues both', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

    // Player A joins
    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Player B joins — triggers match — but createDuel fails
    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // After compensation, both should be re-queued (not stuck in duel)
    expect(await queue.isInDuel(PLAYER_A)).toBe(false);
    expect(await queue.isInDuel(PLAYER_B)).toBe(false);

    // Both should be back in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);
    expect(await queue.isInQueue(PLAYER_B)).toBe(true);
  });

  // ── G4.10b: Match + saga failure should notify BOTH with duel:cancelled ──

  it('G4.10b — match found + createDuel fails → duel:cancelled sent to both players', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('gas estimation failed'));

    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Both players should receive duel:cancelled via notifyPlayers
    const cancelledCall = (deps.sessions.notifyPlayers as any).mock.calls.find(
      (c: any[]) => c[1]?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();
    expect(cancelledCall[0]).toEqual([PLAYER_A, PLAYER_B]);
  });

  // ── G4.12: MatchmakingUpdated event includes correct queueDepth ─────

  it('G4.12 — after join, MatchmakingUpdated emitted with correct queueDepth', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    expect(deps.bus!.emit).toHaveBeenCalledWith('MatchmakingUpdated', {
      tierId: TIER_1,
      gameType: COIN_FLIP,
      queueDepth: 1,
    });
  });

  // ── G4.13: Auto-leave sends MatchmakingUpdated for the NEW queue ────

  it('G4.13 — auto-leave + rejoin emits MatchmakingUpdated for the new queue', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join COIN_FLIP
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    // Switch to DICE (auto-leave)
    await handleJoinQueue(ws, { tier: TIER_1, gameType: DICE }, deps);

    // Should have emitted MatchmakingUpdated for the DICE queue
    const emitCalls = (deps.bus!.emit as any).mock.calls;
    const diceUpdate = emitCalls.find(
      (c: any[]) => c[0] === 'MatchmakingUpdated' && c[1]?.gameType === DICE,
    );
    expect(diceUpdate).toBeDefined();
    expect(diceUpdate[1].queueDepth).toBe(1);
  });

  // ── G4.14: Stale recovery calls duelState.clearPlayerDuels ──────────

  it('G4.14 — stale inDuel recovery calls duelState.clearPlayerDuels', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const clearPlayerDuelsSpy = vi.spyOn(duelState, 'clearPlayerDuels');
    const deps = makeDeps({ matchmaking: queue, duelState });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    // On-chain says NOT inDuel, balance is sufficient
    (deps.publicClient.readContract as any).mockImplementation(({ functionName }: any) => {
      if (functionName === 'inDuel') return Promise.resolve(false);
      if (functionName === 'balances') return Promise.resolve(100_000000n);
      return Promise.resolve(0n);
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // duelState.clearPlayerDuels should have been called
    expect(clearPlayerDuelsSpy).toHaveBeenCalledWith(PLAYER_A);
  });

  // ── G4.15: On-chain check failure → error code sent (RED) ───────────

  it('G4.15 — on-chain inDuel check throws → original ALREADY_IN_DUEL error persists', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    // Balance check succeeds, but inDuel check throws
    (deps.publicClient.readContract as any).mockImplementation(({ functionName }: any) => {
      if (functionName === 'balances') return Promise.resolve(100_000000n);
      if (functionName === 'inDuel') return Promise.reject(new Error('RPC timeout'));
      return Promise.resolve(0n);
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Should send ALREADY_IN_DUEL error (recovery failed)
    const error = findSent(ws, 'error');
    expect(error).toBeDefined();
    expect(error.payload.code).toBe('ALREADY_IN_DUEL');
  });

  // ── G4.16: Auto-leave emits MatchmakingUpdated for OLD queue (RED) ──

  it('G4.16 — auto-leave emits MatchmakingUpdated for the OLD queue with decreased depth', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join COIN_FLIP
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    (deps.bus!.emit as any).mockClear();

    // Switch to DICE (auto-leave COIN_FLIP)
    await handleJoinQueue(ws, { tier: TIER_1, gameType: DICE }, deps);

    // DESIRED: MatchmakingUpdated should be emitted for the OLD queue (COIN_FLIP)
    // showing depth = 0, so other clients can update their UI
    const emitCalls = (deps.bus!.emit as any).mock.calls;
    const oldQueueUpdate = emitCalls.find(
      (c: any[]) =>
        c[0] === 'MatchmakingUpdated' && c[1]?.gameType === COIN_FLIP,
    );
    expect(oldQueueUpdate).toBeDefined();
    expect(oldQueueUpdate[1].queueDepth).toBe(0);
  });

  // ── G4.17: Auto-leave sends queue:left before queue:joined (RED) ────

  it('G4.17 — auto-leave sends queue:left for old queue before new queue:joined', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join COIN_FLIP
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // Switch to DICE
    await handleJoinQueue(ws, { tier: TIER_1, gameType: DICE }, deps);

    // DESIRED: The client should receive queue:left for the old queue
    // so the UI can transition cleanly (leave old → join new)
    const messages = sentMessages(ws);
    const leftIdx = messages.findIndex((m: any) => m.type === 'queue:left');
    const secondJoinedIdx = messages.findIndex(
      (m: any, i: number) => i > 0 && m.type === 'queue:joined' && m.payload?.gameType === DICE,
    );

    expect(leftIdx).toBeGreaterThan(-1); // queue:left must exist
    expect(secondJoinedIdx).toBeGreaterThan(-1);
    expect(leftIdx).toBeLessThan(secondJoinedIdx); // left before joined
  });

  // ── Edge: ws.address is undefined ───────────────────────────────────

  it('G4.11 — ws.address undefined → handler returns immediately, no crash', async () => {
    const ws = makeWs(PLAYER_A);
    (ws as any).address = undefined;
    const deps = makeDeps();

    // Should not throw
    await expect(
      handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps),
    ).resolves.toBeUndefined();

    // Nothing sent
    expect(sentMessages(ws)).toHaveLength(0);
  });
});
