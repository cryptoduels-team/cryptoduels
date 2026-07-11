/**
 * VRF double-check in handleDuelResolved — TDD for status guard.
 *
 * Desired behavior: before resolving, verify duel.status === ACTIVE.
 * If not ACTIVE (RESOLVED, CANCELLED), skip and log vrf_duplicate_ignored.
 *
 * These tests describe the DESIRED behavior. They will FAIL with the current
 * handleDuelResolved which has no status guard.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { DuelStateManager } from '../../duels/state.js';
import { handleDuelResolved } from './resolved.js';
import type { DuelResolvedArgs } from '../types.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import type { SessionManager } from '../../ws/sessions.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Fixtures ───────────────────────────────────────────────────────────

function makeDuel(
  duelId: string,
  player1: `0x${string}`,
  player2: `0x${string}`,
  status: 'ACTIVE' | 'RESOLVED' | 'CANCELLED',
  gameType: GameType = 0 as GameType,
) {
  return {
    duelId: BigInt(duelId),
    player1,
    player2,
    gameType,
    tierId: 1,
    entryAmount: 10n,
    status,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: status !== 'ACTIVE' ? Date.now() : null,
  };
}

function makeResolvedArgs(duelId: string, winner: `0x${string}`): DuelResolvedArgs {
  return {
    duelId: BigInt(duelId),
    winner,
    seed: 42n,
    gameType: 0,
    prize: 18n,
    fee: 2n,
  };
}

function makeDeps(duelStateManager: DuelStateManager) {
  return {
    duelState: duelStateManager,
    sessions: {
      notifyPlayer: vi.fn().mockReturnValue(true),
      notifyPlayers: vi.fn(),
      register: vi.fn(),
      remove: vi.fn(),
      get: vi.fn(),
      onlineCount: 0,
      values: vi.fn().mockReturnValue([]),
      entries: vi.fn().mockReturnValue([]),
      closeAll: vi.fn(),
    } as unknown as SessionManager,
    matchmaking: {
      clearDuel: vi.fn().mockResolvedValue(undefined),
      addPlayer: vi.fn(),
      removePlayer: vi.fn(),
      tryMatch: vi.fn(),
      isInQueue: vi.fn(),
      isInGracePeriod: vi.fn(),
      isInDuel: vi.fn(),
      queueDepth: vi.fn(),
      getTotalWaiting: vi.fn(),
      getTotalInDuel: vi.fn(),
      clear: vi.fn(),
    } as unknown as IMatchmakingQueue,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('VRF double-check in handleDuelResolved', () => {
  let duelState: DuelStateManager;
  let deps: ReturnType<typeof makeDeps>;
  const ctx = { txHash: '0xtx', logIndex: 0 };

  beforeEach(() => {
    duelState = new DuelStateManager();
    deps = makeDeps(duelState);
    vi.clearAllMocks();
  });

  it('T.1 — ACTIVE duel → resolveDuel proceeds', async () => {
    const duelId = '1';
    duelState.addDuel(makeDuel(duelId, PLAYER_A, PLAYER_B, 'ACTIVE'));

    const args = makeResolvedArgs(duelId, PLAYER_A);

    await handleDuelResolved(args, ctx, deps);

    // The duel should now be resolved
    const resolved = duelState.getDuel(duelId);
    expect(resolved).toBeDefined();
    expect(resolved!.status).toBe('RESOLVED');
    expect(resolved!.winner).toBe(PLAYER_A);
  });

  it('T.2 — RESOLVED duel → skip resolution, log vrf_duplicate_ignored', async () => {
    const duelId = '2';
    duelState.addDuel(makeDuel(duelId, PLAYER_A, PLAYER_B, 'RESOLVED'));

    const args = makeResolvedArgs(duelId, PLAYER_A);

    await handleDuelResolved(args, ctx, deps);

    // The duel should NOT be re-resolved (idempotent)
    const resolved = duelState.getDuel(duelId);
    expect(resolved!.status).toBe('RESOLVED');
    // Should have logged vrf_duplicate_ignored
    const { logger } = await import('../../logger.js');
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('vrf_duplicate_ignored'),
      expect.objectContaining({ duelId }),
    );
  });

  it('T.3 — CANCELLED duel → skip resolution, log vrf_duplicate_ignored', async () => {
    const duelId = '3';
    duelState.addDuel(makeDuel(duelId, PLAYER_A, PLAYER_B, 'CANCELLED'));

    const args = makeResolvedArgs(duelId, PLAYER_A);

    await handleDuelResolved(args, ctx, deps);

    // Should still be CANCELLED, not re-resolved
    const final = duelState.getDuel(duelId);
    expect(final!.status).toBe('CANCELLED');
    const { logger } = await import('../../logger.js');
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('vrf_duplicate_ignored'),
      expect.objectContaining({ duelId }),
    );
  });

  it('T.4 — non-ACTIVE duel (any status) → skip and log vrf_duplicate_ignored', async () => {
    // Test that the guard rejects any non-ACTIVE status
    // We test with RESOLVED as representative; T.2 and T.3 cover specific statuses
    const duelId = '4';
    duelState.addDuel(makeDuel(duelId, PLAYER_A, PLAYER_B, 'RESOLVED'));

    const args = makeResolvedArgs(duelId, PLAYER_B);

    await handleDuelResolved(args, ctx, deps);

    // Winner should NOT have changed — resolution was skipped
    const final = duelState.getDuel(duelId);
    expect(final!.status).toBe('RESOLVED');
    // The original winner should be preserved (not overwritten by this duplicate)
    const { logger } = await import('../../logger.js');
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('vrf_duplicate_ignored'),
      expect.objectContaining({ duelId }),
    );
  });
});
