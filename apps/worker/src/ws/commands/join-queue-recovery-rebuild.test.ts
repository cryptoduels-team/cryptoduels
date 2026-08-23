/**
 * handleJoinQueue — on-chain inDuel recovery: reconstruct duel state when
 * the player is on-chain in a duel but the worker has no record of it.
 *
 * TDD RED phase — tests describe DESIRED behavior:
 *   When addPlayer returns ALREADY_IN_DUEL AND on-chain inDuel=true,
 *   the worker queries lastActiveDuelId + duels() to reconstruct the duel,
 *   adds it to duelState, and notifies the player (match:found pattern)
 *   instead of sending ALREADY_IN_DUEL error.
 *
 * Current code: if on-chain inDuel=true → silently skips recovery, then
 * addPlayer still returns ALREADY_IN_DUEL → sendError(ws, 'ALREADY_IN_DUEL').
 * Expected code: on on-chain inDuel && !workerHasDuel → reconstruct + notify.
 */

import { findMessageOrFail } from '@cryptoduels/shared/src/testing/find-message.js';
import { GameType as GT, DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { DuelStateManager } from '../../duels/state.js';
import type { HandlerDeps } from '../handlers.js';
import { handleJoinQueue } from './join-queue.js';

/** Check that sessions.notifyPlayer was called with a message of the given type. */
function expectNotifyPlayerMessageType(
  sessions: HandlerDeps['sessions'],
  messageType: string,
): void {
  // biome-ignore lint/suspicious/noExplicitAny: test — sessions mock
  const callArgs = (sessions.notifyPlayer as any).mock.calls;
  const found = callArgs.find(
    (c: unknown[]) => (c[1] as { type: string })?.type === messageType,
  );
  expect(found).toBeDefined();
}

// ── Local alias (preserves existing call-sites) ──────────────────────

const makeDeps = makeHandlerDeps;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Mock on-chain duel tuple — same order as CryptoDuelsVault.on-chain struct:
 * [player1, player2, entryAmount, gameType, tier, status, createdBlock, vrfRequestHash]
 */
function mockDuelTuple(): unknown[] {
  return [
    PLAYER_A, // [0] player1
    PLAYER_B, // [1] player2
    1_000000n, // [2] entryAmount (1 USDC)
    COIN_FLIP, // [3] gameType
    TIER_1, // [4] tier
    DuelStatus.ACTIVE, // [5] status
    1n, // [6] createdBlock
    `0x${'00'.repeat(32)}`, // [7] vrfRequestHash
  ];
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('handleJoinQueue — on-chain inDuel recovery (rebuild)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── B1: inDuel on-chain, worker has no duel → REBUILD state ────────

  it('B1 — addPlayer fails ALREADY_IN_DUEL, on-chain inDuel=true, worker has no duel → NOT sendError, REBUILD duelState, notify match:found', async () => {
    const ws = makeWs(PLAYER_A);
    const duelState = new DuelStateManager();

    // Build deps where:
    // 1. addPlayer returns ALREADY_IN_DUEL (simulating stale queue state)
    // 2. on-chain inDuel returns true (player is genuinely on-chain in a duel)
    // 3. worker duelState has NO record of this duel
    // 4. lastActiveDuelId returns the duel id
    // 5. duels(duelId) returns the full duel tuple
    const duelId = '5n';
    const deps = makeDeps({
      matchmaking: {
        addPlayer: vi.fn().mockResolvedValue({
          success: false,
          errorCode: 'ALREADY_IN_DUEL',
        }),
        clearDuel: vi.fn().mockResolvedValue(undefined),
      } as unknown as HandlerDeps['matchmaking'],
      duelState,
      publicClient: {
        readContract: vi.fn().mockImplementation(
          ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
            if (functionName === 'inDuel') {
              return Promise.resolve(true); // on-chain: player IS in a duel
            }
            if (functionName === 'balances') {
              return Promise.resolve(100_000_000n);
            }
            if (functionName === 'lastActiveDuelId') {
              return Promise.resolve(BigInt(5));
            }
            if (functionName === 'duels') {
              return Promise.resolve(mockDuelTuple());
            }
            return Promise.resolve(0n);
          },
        ),
      } as unknown as HandlerDeps['publicClient'],
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // ❌ NOT sendError ALREADY_IN_DUEL (this is what the OLD code does)
    const error = sentMessages(ws).find(
      (m: unknown) => (m as { type?: string }).type === 'error',
    );
    expect(error).toBeUndefined();

    // ✅ duelState.addDuel WAS called — the worker reconstructs the duel
      // biome-ignore lint/suspicious/noExplicitAny: test — addDuel is on DuelStateManager
    expect(duelState.addDuel).toHaveBeenCalledWith(
      expect.objectContaining({
        // biome-ignore lint/suspicious/noExplicitAny: test — WorkerDuel type
        duelId: expect.any(BigInt),
        // biome-ignore lint/suspicious/noExplicitAny: test
        player1: PLAYER_A,
        // biome-ignore lint/suspicious/noExplicitAny: test
        player2: PLAYER_B,
        // biome-ignore lint/suspicious/noExplicitAny: test
        gameType: COIN_FLIP,
        // biome-ignore lint/suspicious/noExplicitAny: test
        tierId: TIER_1,
        // biome-ignore lint/suspicious/noExplicitAny: test
        status: 'ACTIVE',
      }),
    );

    // ✅ Player notified with match:found via sessions.notifyPlayer (deliveryManager not mocked → fallback path)
    const messages = sentMessages(ws);
    const foundInWs = messages.find(
      (m: unknown) => (m as { type?: string }).type === 'match:found',
    );
    // WS messages are no longer sent directly — they go through sessions.notifyPlayer
    expect(foundInWs).toBeUndefined();
    // Verify the notification was delivered via the critical path
    expectNotifyPlayerMessageType(deps.sessions, 'match:found');
  });

  // ── B2: lastActiveDuelId = 0 → no duel to reconstruct → error ──────

  it('B2 — on-chain inDuel=true but lastActiveDuelId=0 → cannot reconstruct → sendError ALREADY_IN_DUEL', async () => {
    const ws = makeWs(PLAYER_A);
    const duelState = new DuelStateManager();
    const addDuelSpy = vi.spyOn(duelState, 'addDuel');

    const deps = makeDeps({
      matchmaking: {
        addPlayer: vi.fn().mockResolvedValue({
          success: false,
          errorCode: 'ALREADY_IN_DUEL',
        }),
        clearDuel: vi.fn().mockResolvedValue(undefined),
      } as unknown as HandlerDeps['matchmaking'],
      duelState,
      publicClient: {
        readContract: vi.fn().mockImplementation(
          ({ functionName }: { functionName: string }) => {
            if (functionName === 'inDuel') return Promise.resolve(true);
            if (functionName === 'balances') return Promise.resolve(100_000_000n);
            if (functionName === 'lastActiveDuelId') return Promise.resolve(0n); // no active duel ref
            return Promise.resolve(0n);
          },
        ),
      } as unknown as HandlerDeps['publicClient'],
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // No addDuel called — nothing to reconstruct
    // biome-ignore lint/suspicious/noExplicitAny: test
    expect(duelState.addDuel).not.toHaveBeenCalled();

    // Error sent — cannot resolve, tell client
    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe('ALREADY_IN_DUEL');
  });

  // ── B3: on-chain check throws → error preserved ────────────────────

  it('B3 — on-chain inDuel throws → ALREADY_IN_DUEL error persists (recovery failed)', async () => {
    const ws = makeWs(PLAYER_A);
    const duelState = new DuelStateManager();
    vi.spyOn(duelState, 'addDuel');

    const deps = makeDeps({
      matchmaking: {
        addPlayer: vi.fn().mockResolvedValue({
          success: false,
          errorCode: 'ALREADY_IN_DUEL',
        }),
        clearDuel: vi.fn().mockResolvedValue(undefined),
      } as unknown as HandlerDeps['matchmaking'],
      duelState,
      publicClient: {
        readContract: vi.fn().mockImplementation(
          ({ functionName }: { functionName: string }) => {
            if (functionName === 'inDuel') {
              return Promise.reject(new Error('RPC timeout'));
            }
            if (functionName === 'balances') return Promise.resolve(100_000_000n);
            return Promise.resolve(0n);
          },
        ),
      } as unknown as HandlerDeps['publicClient'],
    });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);

    // biome-ignore lint/suspicious/noExplicitAny: test
    expect(duelState.addDuel).not.toHaveBeenCalled();

    const error = findMessageOrFail(sentMessages(ws), 'error');
    expect(error.payload.code).toBe('ALREADY_IN_DUEL');
  });
});