/**
 * handleDuelCreated — idempotency guard (RED phase).
 *
 * TDD RED: `handleDuelCreated` does NOT check for existing duels before
 * processing. When the saga's onReceiptSuccess callback fires and reuses
 * handleDuelCreated, the handler must be idempotent — the same DuelCreated
 * event from the late EventProcessor must NOT duplicate state or notifications.
 *
 * Expected behavior:
 *   I1 — second call with same duelId → early-return if hasDuel(duelId),
 *        addDuel NOT called a second time,
 *        deliveryManager.trackCritical (match:found) NOT called a second time,
 *        bus emit DuelCreated NOT emitted a second time.
 *
 * Prerequisite: DuelStateManager.hasDuel(duelId) must exist.
 *               The saga's onReceiptSuccess caller will reuse handleDuelCreated
 *               → this handler must be safe to call twice for the same duelId.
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
import { handleDuelCreated } from './created.js';

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;

describe('Command: handleDuelCreated — idempotency', () => {
  it('I1 — second call with same duelId does NOT re-emit match:found, addDuel spy count stays 1', async () => {
    const duelState = new DuelStateManager();
    const sessions = makeSessions();
    const _matchmaking = new MatchmakingQueue();
    const bus = makeBus();
    const deliveryManager = makeDeliveryManager();

    const addDuelSpy = vi.spyOn(duelState, 'addDuel');

    // First call — registers duel normally
    await handleDuelCreated(
      {
        duelId: 42n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      },
      { txHash: '0xaaa', logIndex: 0 },
      { duelState, sessions, bus, deliveryManager, vaultAddress: VAULT },
    );

    // Second call — same duelId (late EventProcessor or onReceiptSuccess replay)
    await handleDuelCreated(
      {
        duelId: 42n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      },
      { txHash: '0xaaa', logIndex: 0 },
      { duelState, sessions, bus, deliveryManager, vaultAddress: VAULT },
    );

    // addDuel called ONCE — not duplicated
    expect(addDuelSpy).toHaveBeenCalledTimes(1);

    // match:found NOT sent twice — trackCritical count stays at 2 (not 4)
    const trackCalls = vi.mocked(deliveryManager.trackCritical).mock.calls;
    const matchFoundCalls = trackCalls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundCalls).toHaveLength(2);

    // bus DID NOT emit DuelCreated twice
    const duelCreatedEmits = (bus.emit as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => c[0] === 'DuelCreated',
    );
    expect(duelCreatedEmits).toHaveLength(1);

    // State intact — the original duel is still ACTIVE (not overwritten)
    const duel = duelState.getDuel('42');
    expect(duel).toBeDefined();
    expect(duel?.status).toBe(WorkerDuelStatus.ACTIVE);
    expect(duel?.player1).toBe(PLAYER1.toLowerCase());
    expect(duel?.player2).toBe(PLAYER2.toLowerCase());
  });
});
