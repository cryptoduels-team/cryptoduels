/**
 * CQRS command handler tests — standalone handler tests.
 *
 * Tests the extracted command functions independently from EventProcessor.
 * Each function receives typed deps via params, making them testable
 * without the full processor wiring.
 */

import { describe, expect, it, vi } from 'vitest';
import { DuelStateManager, WorkerDuelStatus } from '../../duels/state.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  COIN_FLIP,
  makeBus,
  makeDeliveryManager,
  makeSessions,
  PLAYER1,
  PLAYER2,
} from '../processor-test-helpers.js';
import { handleDuelCancelled } from './cancelled.js';
import { handleDuelCreated } from './created.js';
import { handleDuelExpired } from './expired.js';
import { handleDuelResolved } from './resolved.js';

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;

// ── Command: handleDuelCreated ──────────────────────────────────────

describe('Command: handleDuelCreated', () => {
  it('C.1 — registers duel in duelState with ACTIVE status', async () => {
    const duelState = new DuelStateManager();
    const sessions = makeSessions();
    const _matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelCreated(
      {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      },
      { txHash: '0xaaa', logIndex: 0 },
      { duelState, sessions, bus, deliveryManager, vaultAddress: VAULT },
    );

    const duel = duelState.getDuel('1');
    expect(duel).toBeDefined();
    expect(duel?.status).toBe(WorkerDuelStatus.ACTIVE);
    expect(duel?.player1).toBe(PLAYER1.toLowerCase());
    expect(duel?.player2).toBe(PLAYER2.toLowerCase());
  });

  it('C.2 — bus emits DuelCreated event', async () => {
    const duelState = new DuelStateManager();
    const sessions = makeSessions();
    const _matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelCreated(
      {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      },
      { txHash: '0xaaa', logIndex: 0 },
      { duelState, sessions, bus, deliveryManager, vaultAddress: VAULT },
    );

    expect(bus.emit).toHaveBeenCalledWith(
      'DuelCreated',
      expect.objectContaining({
        duelId: '1',
        player1: PLAYER1.toLowerCase(),
        player2: PLAYER2.toLowerCase(),
        gameType: COIN_FLIP,
        txHash: '0xaaa',
      }),
    );
  });

  it('C.3 — sends match:found to both players via deliveryManager', async () => {
    const duelState = new DuelStateManager();
    const sessions = makeSessions();
    const _matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelCreated(
      {
        duelId: 42n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 5_000000n,
      },
      { txHash: '0xbbb', logIndex: 0 },
      { duelState, sessions, bus, deliveryManager, vaultAddress: VAULT },
    );

    const calls = vi.mocked(deliveryManager.trackCritical).mock.calls;
    const matchFoundCalls = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundCalls).toHaveLength(2);

    // Player1 sees player2 as opponent
    const p1Call = matchFoundCalls.find((c: unknown[]) => c[0] === PLAYER1.toLowerCase());
    expect(p1Call).toBeDefined();
    expect(((p1Call as unknown[])[1] as { payload: Record<string, unknown> }).payload).toEqual(
      expect.objectContaining({
        duelId: '42',
        opponent: PLAYER2.toLowerCase(),
        entryAmount: '5000000',
      }),
    );
  });

  it('C.4 — deliveryManager not provided → falls back to sessions.notifyPlayer', async () => {
    const duelState = new DuelStateManager();
    const sessions = makeSessions();
    const _matchmaking = new MatchmakingQueue();
    const bus = makeBus();

    await handleDuelCreated(
      {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      },
      { txHash: '0xccc', logIndex: 0 },
      { duelState, sessions, bus, vaultAddress: VAULT },
    );

    expect(sessions.notifyPlayer).toHaveBeenCalled();
    const calls = vi.mocked(sessions.notifyPlayer).mock.calls;
    const matchFoundCalls = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundCalls).toHaveLength(2);
  });
});

// ── Command: handleDuelResolved ─────────────────────────────────────

describe('Command: handleDuelResolved', () => {
  function seedDuel(duelState: DuelStateManager) {
    duelState.addDuel({
      duelId: 1n,
      player1: PLAYER1.toLowerCase() as `0x${string}`,
      player2: PLAYER2.toLowerCase() as `0x${string}`,
      gameType: COIN_FLIP,
      tierId: 1,
      entryAmount: 1_000000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });
  }

  it('C.5 — resolveDuel + clearDuel for both players', async () => {
    const duelState = new DuelStateManager();
    seedDuel(duelState);
    const sessions = makeSessions();
    const matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    // Put players in duel state
    await matchmaking.addPlayer(PLAYER1.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
    await matchmaking.addPlayer(PLAYER2.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
    await matchmaking.tryMatch(1, COIN_FLIP);

    await handleDuelResolved(
      {
        duelId: 1n,
        winner: PLAYER1,
        seed: 12345n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      },
      { txHash: '0xddd', logIndex: 0 },
      { duelState, sessions, matchmaking, bus, deliveryManager },
    );

    // Duel resolved
    const duel = duelState.getDuel('1');
    expect(duel?.status).toBe(WorkerDuelStatus.RESOLVED);
    expect(duel?.winner).toBe(PLAYER1.toLowerCase());

    // Both players cleared from matchmaking
    expect(await matchmaking.isInDuel(PLAYER1.toLowerCase() as `0x${string}`)).toBe(false);
    expect(await matchmaking.isInDuel(PLAYER2.toLowerCase() as `0x${string}`)).toBe(false);
  });

  it('C.6 — bus emits DuelResolved + WS notifies both players', async () => {
    const duelState = new DuelStateManager();
    seedDuel(duelState);
    const sessions = makeSessions();
    const matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelResolved(
      {
        duelId: 1n,
        winner: PLAYER1,
        seed: 99999n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      },
      { txHash: '0xeee', logIndex: 0 },
      { duelState, sessions, matchmaking, bus, deliveryManager },
    );

    // Bus event
    expect(bus.emit).toHaveBeenCalledWith(
      'DuelResolved',
      expect.objectContaining({
        duelId: '1',
        winner: PLAYER1.toLowerCase(),
        seed: '99999',
      }),
    );

    // WS notification
    const calls = vi.mocked(deliveryManager.trackCritical).mock.calls;
    const resolvedCalls = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:resolved',
    );
    expect(resolvedCalls).toHaveLength(2);
  });
});

// ── Command: handleDuelCancelled ────────────────────────────────────

describe('Command: handleDuelCancelled', () => {
  function seedDuel(duelState: DuelStateManager) {
    duelState.addDuel({
      duelId: 1n,
      player1: PLAYER1.toLowerCase() as `0x${string}`,
      player2: PLAYER2.toLowerCase() as `0x${string}`,
      gameType: COIN_FLIP,
      tierId: 1,
      entryAmount: 1_000000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });
  }

  it('C.7 — cancelDuel + clearDuel + bus emit + WS notify', async () => {
    const duelState = new DuelStateManager();
    seedDuel(duelState);
    const sessions = makeSessions();
    const matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelCancelled(
      { duelId: 1n },
      { txHash: '0xfff', logIndex: 0 },
      { duelState, sessions, matchmaking, bus, deliveryManager },
    );

    // Duel cancelled
    const duel = duelState.getDuel('1');
    expect(duel?.status).toBe(WorkerDuelStatus.CANCELLED);

    // Bus event
    expect(bus.emit).toHaveBeenCalledWith(
      'DuelCancelled',
      expect.objectContaining({
        duelId: '1',
        player: PLAYER1.toLowerCase(),
      }),
    );

    // WS notification
    const calls = vi.mocked(deliveryManager.trackCritical).mock.calls;
    const cancelledCalls = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCalls).toHaveLength(2);
  });
});

// ── Command: handleDuelExpired ──────────────────────────────────────

describe('Command: handleDuelExpired', () => {
  function seedDuel(duelState: DuelStateManager) {
    duelState.addDuel({
      duelId: 1n,
      player1: PLAYER1.toLowerCase() as `0x${string}`,
      player2: PLAYER2.toLowerCase() as `0x${string}`,
      gameType: COIN_FLIP,
      tierId: 1,
      entryAmount: 1_000000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });
  }

  it('C.8 — expireDuel + clearDuel + WS notify', async () => {
    const duelState = new DuelStateManager();
    seedDuel(duelState);
    const sessions = makeSessions();
    const matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelExpired(
      { duelId: 1n },
      { txHash: '0xeee', logIndex: 0 },
      { duelState, sessions, matchmaking, bus, deliveryManager },
    );

    // Duel expired
    const duel = duelState.getDuel('1');
    expect(duel?.status).toBe(WorkerDuelStatus.EXPIRED);

    // WS notification (force_cancelled wire type with reason 'expired')
    const calls = vi.mocked(deliveryManager.trackCritical).mock.calls;
    const expiredCalls = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:force_cancelled',
    );
    expect(expiredCalls).toHaveLength(2);

    // Payload contains the machine reason token (web maps it to the label)
    const p1Call = expiredCalls.find((c: unknown[]) => c[0] === PLAYER1.toLowerCase());
    expect(p1Call).toBeDefined();
    expect(((p1Call as unknown[])[1] as { payload: { reason: string } }).payload.reason).toBe(
      'expired',
    );
  });

  it('C.9 — unknown duel is ignored', async () => {
    const duelState = new DuelStateManager();
    // No duel seeded
    const sessions = makeSessions();
    const matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    await handleDuelExpired(
      { duelId: 999n },
      { txHash: '0xddd', logIndex: 0 },
      { duelState, sessions, matchmaking, bus, deliveryManager },
    );

    // No state mutation
    expect(duelState.getDuel('999')).toBeUndefined();
    expect(bus.emit).not.toHaveBeenCalled();
    expect(deliveryManager.trackCritical).not.toHaveBeenCalled();
  });

  // Note: idempotency of second call is covered by the state machine's
  // terminal-state check (canTransition(4, 4) = false). The handler's
  // notifyDuelExpired is only called AFTER expireDuel succeeds, so if
  // expireDuel rejects, no notification fires.
});
