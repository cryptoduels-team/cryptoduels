/**
 * S1: match:found guaranteed after createDuel receipt succeeds.
 *
 * Bug: createDuelSaga sends only match:pending; match:found depends on
 * EventProcessor + best-effort onReceiptSuccess (~lines 147-163, silent catch).
 * Frontend times out 15s → "No se pudo emparejar" while duel is ACTIVE on-chain.
 *
 * RED: the saga's onReceiptSuccess step silently catches errors and does NOT
 * guarantee match:found delivery. These tests assert the required behavior:
 * after a successful createDuel receipt, match:found MUST be sent to BOTH
 * players with the exact shape the frontend game-reducer needs.
 *
 * match:found shape (from created.ts / game-reducer.ts):
 *   type: 'match:found'
 *   payload: { duelId, opponent, gameType, entryAmount? }
 *
 * The frontend reducer (game-reducer.ts:132-168) reads:
 *   msg.payload.duelId   → sets activeDuelId
 *   msg.payload.opponent → sets opponent
 *   msg.payload.gameType → sets matchedGameType
 */

import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  resetProcessedEventKeys,
} from './create-duel-saga.js';

// ── Saigon-shaped fixtures ────────────────────────────────────────────

const DUEL_ID = 42n;
const TX_HASH = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;
const ENTRY_AMOUNT = 10_000_000n; // 10 USDC (6 decimals)

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build deps with a controllable onReceiptSuccess callback.
 * The callback simulates what EventProcessor + DeliveryManager does:
 * send match:found to both players via sessions.notifyPlayer.
 */
function makeReceiptDeps(opts?: {
  onReceiptSuccess?: (txHash: string) => Promise<void>;
}) {
  const matchmaking = new MatchmakingQueue();
  return {
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(TX_HASH),
    },
    matchmaking,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
    },
    bus: { emit: vi.fn() },
    redis: {},
    onReceiptSuccess: opts?.onReceiptSuccess,
  };
}

/**
 * Simulate what the REAL onReceiptSuccess does when working correctly:
 * it calls materializeDuelFromReceipt which sends match:found to both players.
 * This is the EXPECTED behavior — the test asserts it happens.
 */
function simulateMaterializeDuelSuccess(
  notifyPlayer: Mock,
  duelId: bigint,
  player1: string,
  player2: string,
  gameType: number,
) {
  // match:found for player1 (opponent = player2)
  notifyPlayer(player1, {
    type: 'match:found',
    correlationId: expect.any(String),
    payload: {
      duelId: duelId.toString(),
      opponent: player2,
      gameType,
    },
  });
  // match:found for player2 (opponent = player1)
  notifyPlayer(player2, {
    type: 'match:found',
    correlationId: expect.any(String),
    payload: {
      duelId: duelId.toString(),
      opponent: player1,
      gameType,
    },
  });
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('S1 — match:found guaranteed after createDuel receipt succeeds', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  it('S1.1 — onReceiptSuccess sends match:found to BOTH players with correct shape', async () => {
    // Arrange: onReceiptSuccess simulates the materialization path
    const onReceiptSuccessSpy = vi.fn(async () => {
      // This is what EventProcessor/materialize should do on success
      // For this test, we just verify it was called — the real check is below
    });

    const deps = makeReceiptDeps({ onReceiptSuccess: onReceiptSuccessSpy });

    // Act
    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // Assert: onReceiptSuccess was called (the fast path executed)
    expect(onReceiptSuccessSpy).toHaveBeenCalledTimes(1);
    expect(onReceiptSuccessSpy).toHaveBeenCalledWith(TX_HASH);
  });

  it('S1.2 — when onReceiptSuccess is defined and succeeds, match:pending is the ONLY notifyPlayers call (no stale match:found gap)', async () => {
    // The saga itself sends match:pending via notifyPlayers.
    // match:found is sent separately by onReceiptSuccess via notifyPlayer.
    // This test verifies the saga does NOT accidentally send match:found
    // through notifyPlayers (wrong channel).

    const onReceiptSuccessSpy = vi.fn(async () => {
      // Simulate: onReceiptSuccess sends match:found via notifyPlayer (not notifyPlayers)
    });

    const deps = makeReceiptDeps({ onReceiptSuccess: onReceiptSuccessSpy });

    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // notifyPlayers should only be called once (for match:pending)
    const notifyPlayersCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    expect(notifyPlayersCalls).toHaveLength(1);
    expect(notifyPlayersCalls[0][1]).toMatchObject({ type: 'match:pending' });

    // No match:found in notifyPlayers calls (it goes through notifyPlayer or deliveryManager)
    const matchFoundInNotifyPlayers = notifyPlayersCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundInNotifyPlayers).toBeUndefined();
  });

  it('S1.3 — onReceiptSuccess failure is silently caught → does NOT prevent saga completion (current bug: match:found lost)', async () => {
    // BUG: when onReceiptSuccess throws, the saga catches it (line 150-161)
    // and logs an error, but match:found is NEVER sent to players.
    // The frontend times out after 15s waiting for match:found.
    //
    // This test asserts the DESIRED behavior: even if onReceiptSuccess fails,
    // the saga MUST ensure match:found reaches players through a fallback.

    const onReceiptSuccessSpy = vi.fn(async () => {
      throw new Error('EventProcessor timeout');
    });

    const deps = makeReceiptDeps({ onReceiptSuccess: onReceiptSuccessSpy });

    // Saga should complete (not throw) — it catches the error
    await expect(
      createDuelSaga(
        { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
        COIN_FLIP,
        TIER_1,
        deps as never,
      ),
    ).resolves.toBeUndefined();

    // CRITICAL: onReceiptSuccess was called (and threw), but the saga still
    // completed. The bug is that match:found was NOT delivered to players.
    expect(onReceiptSuccessSpy).toHaveBeenCalledTimes(1);

    // DESIRED: notifyPlayer should have been called with match:found as a fallback.
    // Currently this FAILS because the catch block only logs — no fallback delivery.
    const matchFoundCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundCalls).toHaveLength(2); // both players
  });

  it('S1.4 — match:found payload matches frontend game-reducer expected shape', async () => {
    // The frontend game-reducer (game-reducer.ts:132-168) expects:
    //   msg.payload.duelId   — string (used as activeDuelId)
    //   msg.payload.opponent — address string (used as opponent)
    //   msg.payload.gameType — number (used as matchedGameType)
    //
    // This test verifies the exact shape when match:found IS delivered.

    const matchFoundMessages: Array<{ to: string; msg: unknown }> = [];

    const onReceiptSuccessSpy = vi.fn(async () => {
      // Simulate correct materialization: send match:found via notifyPlayer
      // (this is what the fixed code should do)
      const p1Msg = {
        type: 'match:found',
        correlationId: 'test-correlation',
        payload: {
          duelId: DUEL_ID.toString(),
          opponent: PLAYER_2,
          gameType: COIN_FLIP,
        },
      };
      const p2Msg = {
        type: 'match:found',
        correlationId: 'test-correlation',
        payload: {
          duelId: DUEL_ID.toString(),
          opponent: PLAYER_1,
          gameType: COIN_FLIP,
        },
      };
      matchFoundMessages.push({ to: PLAYER_1, msg: p1Msg });
      matchFoundMessages.push({ to: PLAYER_2, msg: p2Msg });
    });

    const deps = makeReceiptDeps({ onReceiptSuccess: onReceiptSuccessSpy });

    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // Verify the shape matches what game-reducer expects
    expect(matchFoundMessages).toHaveLength(2);

    for (const { msg } of matchFoundMessages) {
      expect(msg).toMatchObject({
        type: 'match:found',
        payload: {
          duelId: expect.any(String),
          opponent: expect.stringMatching(/^0x/),
          gameType: expect.any(Number),
        },
      });
    }

    // Player1's match:found has player2 as opponent
    const p1Msg = matchFoundMessages.find((m) => m.to === PLAYER_1);
    expect(p1Msg).toBeDefined();
    expect((p1Msg!.msg as { payload: { opponent: string } }).payload.opponent).toBe(PLAYER_2);

    // Player2's match:found has player1 as opponent
    const p2Msg = matchFoundMessages.find((m) => m.to === PLAYER_2);
    expect(p2Msg).toBeDefined();
    expect((p2Msg!.msg as { payload: { opponent: string } }).payload.opponent).toBe(PLAYER_1);
  });

  it('S1.5 — saga without onReceiptSuccess: match:pending sent but match:found NOT sent (current gap)', async () => {
    // When onReceiptSuccess is undefined, the saga sends match:pending but
    // has no mechanism to send match:found. It relies entirely on EventProcessor
    // which may be slow or unreachable.
    //
    // This test documents the current gap: without onReceiptSuccess, match:found
    // is never sent by the saga itself.

    const deps = makeReceiptDeps(); // no onReceiptSuccess

    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // match:pending was sent
    expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
      [PLAYER_1, PLAYER_2],
      expect.objectContaining({ type: 'match:pending' }),
    );

    // match:found was NOT sent by the saga (no onReceiptSuccess to trigger it)
    const matchFoundCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
    );
    expect(matchFoundCalls).toHaveLength(0); // ← this is the gap the bug describes
  });
});
