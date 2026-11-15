/**
 * handleJoinQueue handler tests — end-to-end TDD.
 *
 * Uses REAL MatchmakingQueue (in-memory). Mocks WS, sessions, duelCreator,
 * publicClient, playerMutex, duelState, bus.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = gaps to fix.
 */

import { findMessageOrFail } from '@cryptoduels/shared/testing/find-message';
import { GameType as GT, INSTANT_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, PLAYER_A, PLAYER_B, PONG, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { DuelStateManager } from '../../duels/state.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { cancelAllBotTimers, resetBotRecoveryState } from '../../matchmaking/bot.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { handleJoinQueue } from './join-queue.js';
import { handleLeaveQueue } from './leave-queue.js';

// ── Local alias for makeDeps (preserves call-sites) ──────────────────

const makeDeps = makeHandlerDeps;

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

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // Player is in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined message sent
    const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
    expect(joined.payload.tier).toBe(TIER_1);
    expect(joined.payload.gameType).toBe(CHESS);
    expect(joined.payload.position).toBe(1);

    // MatchmakingUpdated event emitted on bus
    expect(deps.bus!.emit).toHaveBeenCalledWith(
      'MatchmakingUpdated',
      expect.objectContaining({ tierId: TIER_1, gameType: CHESS }),
    );
  });

  // ── G4.2: Match found on join ───────────────────────────────────────

  it('G4.2 — 2nd player joins → pairing proposes the commit and never signs', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });

    // Player A joins first
    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: CHESS }, deps);

    // Player B joins — should trigger match
    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: CHESS }, deps);

    // ADR-0026: the pairing no longer signs for the players.
    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

    // Each player is told which side of the commitment is theirs.
    const notifyPlayer = vi.mocked(deps.sessions.notifyPlayer);
    const commits = notifyPlayer.mock.calls
      .map(([, payload]) => payload)
      .filter((payload) => payload.type === 'match:commit_required');
    expect(commits).toHaveLength(2);
    const roles = commits.map((c) =>
      c.type === 'match:commit_required' ? c.payload.role : undefined,
    );
    expect(roles.sort()).toEqual(['creator', 'joiner']);
  });

  // ── G4.3: Invalid tier ──────────────────────────────────────────────

  it('G4.3 — tier=99 → INVALID_TIER error sent, player NOT in queue', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: 99, gameType: CHESS }, deps);

    const error = findMessageOrFail(sentMessages(ws), 'error');
    // INVALID_TIER collapses to WsErrorCode.INVALID_MESSAGE (wire code 4002)
    expect(error.payload.code).toBe(WsErrorCode.INVALID_MESSAGE);

    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.4: Invalid gameType ──────────────────────────────────────────

  it('G4.4 — gameType=99 → CHOICE_INVALID error sent', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: TIER_1, gameType: 99 }, deps);

    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe(WsErrorCode.CHOICE_INVALID);

    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.5: No gameType → joins instant queue (gameType undefined until match)

  it('G4.5 — no gameType → joins instant queue, queue:joined has no concrete game', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeDeps();

    await handleJoinQueue(ws, { tier: TIER_1 }, deps);

    const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
    // Instant mode: gameType is assigned at pair time, not at queue-join time.
    // The frontend learns the assigned game from `match:found`.
    // Contract: `queue:joined.payload.gameType?: GameType` (optional, see message.ts).
    expect(joined.payload.gameType).toBeUndefined();
  });

  // ── G4.5b: TWO instant players pair into SAME queue (engram #1681 regression)

  it('G4.5b — two instant-mode players (no gameType) pair atomically with a shared resolved gameType', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });

    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1 }, deps);

    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1 }, deps);

    // ADR-0026: no operator call. The concrete game resolved at pair time must
    // reach both players in the commit proposal, or they would sign for different
    // games.
    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    const commits = vi
      .mocked(deps.sessions.notifyPlayer)
      .mock.calls.map(([, payload]) => payload)
      .filter((payload) => payload.type === 'match:commit_required');
    expect(commits).toHaveLength(2);
    const gameTypes = commits.map((c) =>
      c.type === 'match:commit_required' ? c.payload.gameType : undefined,
    );
    expect(new Set(gameTypes).size).toBe(1);
    expect(INSTANT_GAME_TYPES).toContain(gameTypes[0]);
  });

  // ── G4.6: ALREADY_IN_QUEUE auto-leave ───────────────────────────────

  it('G4.6 — player in queue for CHESS, joins PONG → old queue left, new queue joined', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // First join: CHESS
    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // Second join: PONG — should auto-leave old queue
    await handleJoinQueue(ws, { tier: TIER_1, gameType: PONG }, deps);

    // Should be in queue (new one)
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // Old queue should be empty
    expect(await queue.queueDepth(TIER_1, CHESS)).toBe(0);

    // New queue has the player
    expect(await queue.queueDepth(TIER_1, PONG)).toBe(1);

    // queue:joined sent for the new game
    const joinedMessages = sentMessages(ws).filter(
      (m: unknown) => (m as { type?: string }).type === 'queue:joined',
    );
    expect(joinedMessages.length).toBe(2);
    expect((joinedMessages[1] as { payload: { gameType: number } }).payload.gameType).toBe(PONG);
  });

  // ── G4.7: ALREADY_IN_DUEL stale recovery ───────────────────────────

  it('G4.7 — stale inDuel (on-chain false) → clearDuel → retry succeeds', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const deps = makeDeps({ matchmaking: queue, duelState });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state artificially
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);
    // Now PLAYER_A is inDuel in the queue

    // On-chain says NOT inDuel (stale), balance is sufficient
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(false);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    // Try to join — should detect stale, clear, and re-join
    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // Player should now be in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    // queue:joined should have been sent
    const joined = findSent(ws, 'queue:joined');
    expect(joined).toBeDefined();
  });

  // ── G4.7b: live pairing blocks stale-cleanup ──────────────────────

  it('G4.7b — stale inDuel (on-chain false) + live mm:pending → clearDuel NOT called, PAIRING_IN_PROGRESS sent', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const clearDuelSpy = vi.spyOn(queue, 'clearDuel');
    const addPlayerSpy = vi.spyOn(queue, 'addPlayer');
    const deps = makeDeps({
      matchmaking: queue,
      duelState,
      redis: {
        hgetall: vi.fn().mockResolvedValue({
          partner: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          gameType: '3',
          tierId: '1',
          role: 'creator',
          roleSince: '1700000000000',
        }),
        set: vi.fn().mockResolvedValue('OK'),
        zrank: vi.fn().mockResolvedValue(0),
        zrange: vi.fn().mockResolvedValue([]),
      } as unknown as HandlerDeps['redis'],
    });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    // On-chain says NOT inDuel (stale), balance sufficient
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(false);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    // Clear addPlayer spy (setup calls don't count)
    addPlayerSpy.mockClear();

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // clearDuel NOT called — pairing is live
    expect(clearDuelSpy).not.toHaveBeenCalled();

    // addPlayer called exactly once (the original call in doJoinQueue)
    expect(addPlayerSpy).toHaveBeenCalledTimes(1);

    // PAIRING_IN_PROGRESS error sent
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe(WsErrorCode.PAIRING_IN_PROGRESS);

    // Player NOT re-queued (still in inDuel from the original tryMatch)
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
  });

  it('G4.7d — no redis dependency → the pairing check cannot run, old cleanup proceeds', async () => {
    // HandlerDeps.redis is optional, so a caller without it must not crash and
    // must not block the player forever. bootstrap.ts passes it (pinned by
    // handler-deps-wiring.test.ts); this case covers a partial test/embedding.
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const clearDuelSpy = vi.spyOn(queue, 'clearDuel');
    const deps = makeDeps({ matchmaking: queue, duelState, redis: undefined });
    const ws = makeWs(PLAYER_A);

    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(false);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_A);
    expect(findSent(ws, 'queue:joined')).toBeDefined();
  });

  // ── G4.7c: no pending match falls through to stale-cleanup ──────

  it('G4.7c — stale inDuel (on-chain false) + no pending → clearDuel called, re-queue happens', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const clearDuelSpy = vi.spyOn(queue, 'clearDuel');
    const deps = makeDeps({
      matchmaking: queue,
      duelState,
      redis: {
        hgetall: vi.fn().mockResolvedValue({}), // no pending match
        set: vi.fn().mockResolvedValue('OK'),
        zrank: vi.fn().mockResolvedValue(0),
        zrange: vi.fn().mockResolvedValue([]),
      } as unknown as HandlerDeps['redis'],
    });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    // On-chain says NOT inDuel (stale), balance sufficient
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(false);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // clearDuel IS called — no live pairing
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_A);

    // Player re-queued
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);
    expect(findSent(ws, 'queue:joined')).toBeDefined();
  });

  // ── G4.8: ALREADY_IN_DUEL real ─────────────────────────────────────

  it('G4.8 — player genuinely in duel (on-chain true) → error sent', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Put player in duel
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    // On-chain confirms inDuel, balance is sufficient
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(true);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    await handleJoinQueue(ws, { tier: TIER_1, gameType: PONG }, deps);

    // Should get error — player is legitimately in duel
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe(WsErrorCode.ALREADY_IN_DUEL);

    // Player should NOT be in queue
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.9: Mutex rate limited ────────────────────────────────────────

  it('G4.9 — playerMutex cannot acquire → RATE_LIMITED error', async () => {
    const deps = makeDeps({
      playerMutex: {
        acquire: vi.fn().mockResolvedValue(null), // Cannot acquire
      } as unknown as HandlerDeps['playerMutex'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe(WsErrorCode.RATE_LIMITED);

    // Player NOT in queue
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── G4.9b: Mutex acquires and releases ──────────────────────────────

  it('G4.9b — playerMutex acquires → release called after handler completes', async () => {
    const releaseFn = vi.fn().mockResolvedValue(undefined);
    const deps = makeDeps({
      playerMutex: {
        acquire: vi.fn().mockResolvedValue(releaseFn),
      } as unknown as HandlerDeps['playerMutex'],
    });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // Mutex was acquired and released
    expect(deps.playerMutex!.acquire).toHaveBeenCalledWith(PLAYER_A);
    expect(releaseFn).toHaveBeenCalledOnce();

    // Player should be in queue (normal flow)
    expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);
  });

  // ── G4.10: Match found but createDuelSaga fails ─────────────────────

  it('G4.10 — pairing never calls createDuel, so there is nothing to compensate', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: CHESS }, deps);

    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: CHESS }, deps);

    // The pairing does not sign, so a failing operator cannot strand anyone: the
    // operator is never called and both players hold a proposal instead.
    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
    expect(await queue.isInQueue(PLAYER_B)).toBe(false);
    // They are matched (proposal written), not queued and not in a duel.
    expect(await queue.isInDuel(PLAYER_A)).toBe(true);
  });

  // ── G4.10b: Match + saga failure should notify BOTH with duel:cancelled ──

  it('G4.10b — no operator transaction means no duel:cancelled path in the pairing', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('gas estimation failed'));

    const wsA = makeWs(PLAYER_A);
    await handleJoinQueue(wsA, { tier: TIER_1, gameType: CHESS }, deps);

    const wsB = makeWs(PLAYER_B);
    await handleJoinQueue(wsB, { tier: TIER_1, gameType: CHESS }, deps);

    // duel:cancelled exists for the operator saga, which the pairing no longer
    // runs. If it fired here it would mean the old path is still wired.
    const cancelledCall = vi
      .mocked(deps.sessions.notifyPlayers)
      .mock.calls.find((c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled');
    expect(cancelledCall).toBeUndefined();
  });

  // ── G4.12: MatchmakingUpdated event includes correct queueDepth ─────

  it('G4.12 — after join, MatchmakingUpdated emitted with correct queueDepth', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    expect(deps.bus!.emit).toHaveBeenCalledWith('MatchmakingUpdated', {
      tierId: TIER_1,
      gameType: CHESS,
      queueDepth: 1,
    });
  });

  // ── G4.13: Auto-leave sends MatchmakingUpdated for the NEW queue ────

  it('G4.13 — auto-leave + rejoin emits MatchmakingUpdated for the new queue', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join CHESS
    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
    // Switch to PONG (auto-leave)
    await handleJoinQueue(ws, { tier: TIER_1, gameType: PONG }, deps);

    // Should have emitted MatchmakingUpdated for the PONG queue
    const emitCalls = vi.mocked(deps.bus!.emit).mock.calls;
    const diceUpdate = emitCalls.find(
      (c: unknown[]) =>
        c[0] === 'MatchmakingUpdated' && (c[1] as { gameType?: number })?.gameType === PONG,
    );
    expect(diceUpdate).toBeDefined();
    expect((diceUpdate![1] as { queueDepth: number }).queueDepth).toBe(1);
  });

  // ── G4.14: Stale recovery calls duelState.clearPlayerDuels ──────────

  it('G4.14 — stale inDuel recovery calls duelState.clearPlayerDuels', async () => {
    const queue = new MatchmakingQueue();
    const duelState = new DuelStateManager();
    const clearPlayerDuelsSpy = vi.spyOn(duelState, 'clearPlayerDuels');
    const deps = makeDeps({ matchmaking: queue, duelState });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    // On-chain says NOT inDuel, balance is sufficient
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'inDuel') return Promise.resolve(false);
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        return Promise.resolve(0n);
      },
    );

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // duelState.clearPlayerDuels should have been called
    expect(clearPlayerDuelsSpy).toHaveBeenCalledWith(PLAYER_A);
  });

  // ── G4.15: On-chain check failure → error code sent (RED) ───────────

  it('G4.15 — on-chain inDuel check throws → original ALREADY_IN_DUEL error persists', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Put player in duel state
    await queue.addPlayer(PLAYER_A, TIER_1, CHESS);
    await queue.addPlayer(PLAYER_B, TIER_1, CHESS);
    await queue.tryMatch(TIER_1, CHESS);

    // Balance check succeeds, but inDuel check throws
    vi.mocked(deps.publicClient.readContract).mockImplementation(
      ({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        if (functionName === 'inDuel') return Promise.reject(new Error('RPC timeout'));
        return Promise.resolve(0n);
      },
    );

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // Should send ALREADY_IN_DUEL error (recovery failed)
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe(WsErrorCode.ALREADY_IN_DUEL);
  });

  // ── G4.16: Auto-leave emits MatchmakingUpdated for OLD queue (RED) ──

  it('G4.16 — auto-leave emits MatchmakingUpdated for the OLD queue with decreased depth', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join CHESS
    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
    vi.mocked(deps.bus!.emit).mockClear();

    // Switch to PONG (auto-leave CHESS)
    await handleJoinQueue(ws, { tier: TIER_1, gameType: PONG }, deps);

    // DESIRED: MatchmakingUpdated should be emitted for the OLD queue (CHESS)
    // showing depth = 0, so other clients can update their UI
    const emitCalls = vi.mocked(deps.bus!.emit).mock.calls;
    const oldQueueUpdate = emitCalls.find(
      (c: unknown[]) =>
        c[0] === 'MatchmakingUpdated' && (c[1] as { gameType?: number })?.gameType === CHESS,
    );
    expect(oldQueueUpdate).toBeDefined();
    expect((oldQueueUpdate![1] as { queueDepth: number }).queueDepth).toBe(0);
  });

  // ── G4.17: Auto-leave sends queue:left before queue:joined (RED) ────

  it('G4.17 — auto-leave sends queue:left for old queue before new queue:joined', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    const ws = makeWs(PLAYER_A);

    // Join CHESS
    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

    // Switch to PONG
    await handleJoinQueue(ws, { tier: TIER_1, gameType: PONG }, deps);

    // DESIRED: The client should receive queue:left for the old queue
    // so the UI can transition cleanly (leave old → join new)
    const messages = sentMessages(ws);
    const leftIdx = messages.findIndex(
      (m: unknown) => (m as { type?: string }).type === 'queue:left',
    );
    const secondJoinedIdx = messages.findIndex(
      (m: unknown, i: number) =>
        i > 0 &&
        (m as { type?: string }).type === 'queue:joined' &&
        (m as { payload?: { gameType?: number } }).payload?.gameType === PONG,
    );

    expect(leftIdx).toBeGreaterThan(-1); // queue:left must exist
    expect(secondJoinedIdx).toBeGreaterThan(-1);
    expect(leftIdx).toBeLessThan(secondJoinedIdx); // left before joined
  });

  // ── Edge: ws.address is undefined ───────────────────────────────────

  it('G4.11 — ws.address undefined → handler returns immediately, no crash', async () => {
    const ws = makeWs(PLAYER_A);
    (ws as unknown as { address: undefined }).address = undefined;
    const deps = makeDeps();

    // Should not throw
    await expect(
      handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps),
    ).resolves.toBeUndefined();

    // Nothing sent
    expect(sentMessages(ws)).toHaveLength(0);
  });

  // ── Skill games, auto-leave retry failure, match edge cases ─────────

  describe('Skill game join + edge cases', () => {
    // ── JQ.1: Chess (skill game) join path ────────────────────────────
    it('JQ.1 — join with gameType: CHESS (3) → player added to chess queue, queue:joined sent', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      const ws = makeWs(PLAYER_A);

      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // Player is in queue
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // queue:joined sent with gameType = CHESS
      const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
      expect(joined.payload.gameType).toBe(CHESS);
      expect(joined.payload.tier).toBe(TIER_1);

      // MatchmakingUpdated emitted for chess queue
      expect(deps.bus!.emit).toHaveBeenCalledWith(
        'MatchmakingUpdated',
        expect.objectContaining({ tierId: TIER_1, gameType: CHESS }),
      );
    });

    // ── JQ.2: Pong (skill game) join path ─────────────────────────────
    it('JQ.2 — join with gameType: PONG (4) → player added to pong queue, queue:joined sent', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      const ws = makeWs(PLAYER_A);

      await handleJoinQueue(ws, { tier: TIER_1, gameType: GT.PONG }, deps);

      // Player is in queue
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // queue:joined sent with gameType = PONG (4)
      const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
      expect(joined.payload.gameType).toBe(GT.PONG);
      expect(joined.payload.tier).toBe(TIER_1);
    });

    // ── JQ.3: Auto-leave retry still fails → MATCHMAKING_ERROR ────────
    it('JQ.3 — auto-leave retry still fails (second addPlayer returns {success: false}) → MATCHMAKING_ERROR sent', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      const ws = makeWs(PLAYER_A);

      // First join succeeds (puts player in queue)
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // Now mock addPlayer to return ALREADY_IN_QUEUE first, then fail on retry
      const originalRemovePlayer = queue.removePlayer.bind(queue);
      const originalGetPlayerQueueInfo = queue.getPlayerQueueInfo.bind(queue);
      const originalQueueDepth = queue.queueDepth.bind(queue);
      let addCallCount = 0;
      const stubbedQueue = {
        ...queue,
        addPlayer: vi.fn().mockImplementation(async () => {
          addCallCount++;
          if (addCallCount === 1) {
            return { success: false, errorCode: 'ALREADY_IN_QUEUE' };
          }
          // Second call (retry) also fails
          return { success: false, errorCode: 'QUEUE_FULL' };
        }),
        removePlayer: vi.fn().mockImplementation(originalRemovePlayer),
        getPlayerQueueInfo: vi.fn().mockImplementation(originalGetPlayerQueueInfo),
        queueDepth: vi.fn().mockImplementation(originalQueueDepth),
        isInQueue: queue.isInQueue.bind(queue),
      } as unknown as IMatchmakingQueue;
      const deps2 = makeDeps({ matchmaking: stubbedQueue });
      const ws2 = makeWs(PLAYER_A);

      await handleJoinQueue(ws2, { tier: TIER_1, gameType: PONG }, deps2);

      // Should send MATCHMAKING_ERROR (or the errorCode from the retry)
      const error = findMessageOrFail(sentMessages(ws2), 'error');
      // The handler uses: result.errorCode ?? 'MATCHMAKING_ERROR'
      // QUEUE_FULL has its own wire code (4023) — distinct from ALREADY_IN_QUEUE (4020)
      expect(error.payload.code).toBe(WsErrorCode.QUEUE_FULL);
    });

    // ── JQ.4: cancelQueueTimeout called for BOTH players on match ─────
    it('JQ.4 — 2nd player joins, match found → cancelQueueTimeout called for both', async () => {
      // We spy on the module-level cancelQueueTimeout
      const cancelQueueTimeoutModule = await import('../../matchmaking/queue-timeout.js');
      const cancelSpy = vi.spyOn(cancelQueueTimeoutModule, 'cancelQueueTimeout');

      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      const wsA = makeWs(PLAYER_A);
      await handleJoinQueue(wsA, { tier: TIER_1, gameType: CHESS }, deps);

      const wsB = makeWs(PLAYER_B);
      await handleJoinQueue(wsB, { tier: TIER_1, gameType: CHESS }, deps);

      // cancelQueueTimeout should have been called for both matched players
      expect(cancelSpy).toHaveBeenCalledWith(PLAYER_A);
      expect(cancelSpy).toHaveBeenCalledWith(PLAYER_B);

      cancelSpy.mockRestore();
    });

    // ── JQ.5: No mutex configured → join proceeds without lock ────────
    it('JQ.5 — deps.playerMutex is undefined → join proceeds normally without lock', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue, playerMutex: undefined });
      const ws = makeWs(PLAYER_A);

      // playerMutex should be undefined (default from factory)
      expect(deps.playerMutex).toBeUndefined();

      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // Player should be in queue — no mutex needed
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // queue:joined sent
      const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
      expect(joined.payload.tier).toBe(TIER_1);
    });
  });

  // ── Anti-spam cooldown tests ────────────────────────────────────────

  describe('Anti-spam cooldown', () => {
    // ── JQ.CD.1: Anti-spam cooldown — second join within 2s → COOLDOWN_ACTIVE ──

    it('JQ.CD.1 — two queue:join within 2s → second gets COOLDOWN_ACTIVE, player NOT in queue', async () => {
      const queue = new MatchmakingQueue();
      const redisSetSpy = vi.fn().mockResolvedValueOnce('OK').mockResolvedValueOnce(null); // first OK, second null (NX failed)
      const deps = makeDeps({
        redis: {
          set: redisSetSpy,
          zrank: vi.fn().mockResolvedValue(0),
          zrange: vi.fn().mockResolvedValue([]),
        } as unknown as HandlerDeps['redis'],
        matchmaking: queue,
      });
      const ws = makeWs(PLAYER_A);

      // First join — succeeds (SET NX returns 'OK')
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // redis.set called with cooldown key, NX, EX, 2
      expect(redisSetSpy).toHaveBeenCalledWith(
        `cryptoduels:mm:cooldown:${PLAYER_A}`,
        '1',
        'NX',
        'EX',
        2,
      );

      // Player added to queue
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // Second join — cooldown active (SET NX returns null)
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      const error = findMessageOrFail(sentMessages(ws), 'error');
      expect(error.payload.code).toBe(WsErrorCode.COOLDOWN_ACTIVE);

      // Player NOT added again (still only 1 in queue)
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      expect(await queue.queueDepth(TIER_1, CHESS)).toBe(1);

      // addPlayer was NOT called (early return on cooldown)
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    // ── JQ.CD.2: Cooldown expires after TTL → second join succeeds ──────

    it('JQ.CD.2 — after cooldown TTL expires (2.1s via fake timers) → second join succeeds normally', async () => {
      const queue = new MatchmakingQueue();
      let setCallCount = 0;
      const deps = makeDeps({
        redis: {
          set: vi.fn().mockImplementation(async (..._args: unknown[]) => {
            setCallCount++;
            // First call: OK (sets cooldown)
            if (setCallCount === 1) return 'OK';
            // After 2s TTL expires, NX will succeed again
            return 'OK';
          }),
          zrank: vi.fn().mockResolvedValue(0),
          zrange: vi.fn().mockResolvedValue([]),
        } as unknown as HandlerDeps['redis'],
        matchmaking: queue,
      });
      const ws = makeWs(PLAYER_A);

      // First join — sets cooldown
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // Advance past the 2s cooldown window
      await vi.advanceTimersByTimeAsync(2100);

      // Second join — cooldown expired, should succeed
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // Should have sent queue:joined (not error)
      const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
      expect(joined.payload.tier).toBe(TIER_1);
      expect(joined.payload.gameType).toBe(CHESS);
    });

    // ── JQ.CD.3: queue:leave clears cooldown → immediate rejoin succeeds ─

    it('JQ.CD.3 — queue:leave clears cooldown → immediate rejoin succeeds', async () => {
      const queue = new MatchmakingQueue();
      const _setCallCount = 0;
      const deps = makeDeps({
        redis: {
          set: vi.fn().mockResolvedValueOnce('OK').mockResolvedValue(null), // first OK (cooldown set), second null (NX fails)
          del: vi.fn().mockResolvedValue(1),
          zrank: vi.fn().mockResolvedValue(0),
          zrange: vi.fn().mockResolvedValue([]),
        } as unknown as HandlerDeps['redis'],
        matchmaking: queue,
      });
      const ws = makeWs(PLAYER_A);

      // First join — sets cooldown
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // Second join — cooldown active
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);
      const error = findMessageOrFail(sentMessages(ws), 'error');
      expect(error.payload.code).toBe(WsErrorCode.COOLDOWN_ACTIVE);

      // Leave queue — should clear cooldown
      await handleLeaveQueue(ws, deps);

      // verify del called on cooldown key
      expect(deps.redis?.del).toHaveBeenCalledWith(`cryptoduels:mm:cooldown:${PLAYER_A}`);

      // Rejoin — should succeed (cooldown was cleared by leave)
      // Reset mock to simulate cooldown being cleared
      vi.mocked(deps.redis!.set).mockResolvedValue('OK');
      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // queue:joined sent (not error)
      const joined = findMessageOrFail(sentMessages(ws), 'queue:joined');
      expect(joined.payload.tier).toBe(TIER_1);
    });

    // ── JQ.CD.4: Cooldown is per-player, not per-connection ─────────────

    it('JQ.CD.4 — cooldown is per-player: same address, different WS connection blocked', async () => {
      const queue = new MatchmakingQueue();
      let setCallCount = 0;
      const deps = makeDeps({
        redis: {
          set: vi.fn().mockImplementation(async () => {
            setCallCount++;
            return setCallCount === 1 ? 'OK' : null; // first OK, second NX fails
          }),
          zrank: vi.fn().mockResolvedValue(0),
          zrange: vi.fn().mockResolvedValue([]),
        } as unknown as HandlerDeps['redis'],
        matchmaking: queue,
      });

      // First WS connection — Player A joins
      const wsA = makeWs(PLAYER_A);
      await handleJoinQueue(wsA, { tier: TIER_1, gameType: CHESS }, deps);
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);

      // Second WS connection — same address, different socket
      const wsB = makeWs(PLAYER_A);

      // Second join — same address, cooldown active (NX fails)
      await handleJoinQueue(wsB, { tier: TIER_1, gameType: CHESS }, deps);

      const error = findMessageOrFail(sentMessages(wsB), 'error');
      expect(error.payload.code).toBe(WsErrorCode.COOLDOWN_ACTIVE);

      // Player NOT added again
      expect(await queue.queueDepth(TIER_1, CHESS)).toBe(1);
    });

    // ── JQ.CD.5: Cooldown check happens BEFORE addPlayer ───────────────

    it('JQ.CD.5 — cooldown check before addPlayer: COOLDOWN_ACTIVE → player NOT in queue', async () => {
      const queue = new MatchmakingQueue();
      let addPlayerCalled = false;
      const deps = makeDeps({
        redis: {
          set: vi.fn().mockResolvedValue(null), // NX fails → cooldown active
          zrank: vi.fn().mockResolvedValue(0),
          zrange: vi.fn().mockResolvedValue([]),
        } as unknown as HandlerDeps['redis'],
        matchmaking: {
          ...queue,
          addPlayer: vi
            .fn()
            .mockImplementation(
              async (address: `0x${string}`, tierId: number, gameType?: number) => {
                addPlayerCalled = true;
                return queue.addPlayer(address, tierId, gameType as GT | undefined);
              },
            ),
        } as unknown as IMatchmakingQueue,
      });
      const ws = makeWs(PLAYER_A);

      await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps);

      // addPlayer was NOT called (early return on cooldown)
      expect(addPlayerCalled).toBe(false);

      // Player NOT in queue
      expect(await queue.isInQueue(PLAYER_A)).toBe(false);

      const error = findMessageOrFail(sentMessages(ws), 'error');
      expect(error.payload.code).toBe(WsErrorCode.COOLDOWN_ACTIVE);
    });
  });
});
