/**
 * Create Duel Saga — on-chain inDuel pre-flight check tests.
 *
 * Verifies that the saga reads the vault.inDuel mapping for both players
 * before submitting the createDuel on-chain transaction, and aborts with
 * compensation if either is already inDuel.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  resetProcessedEventKeys,
} from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga — on-chain inDuel check', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  it('O.1 — happy path: both players not inDuel on-chain → createDuel proceeds', async () => {
    const queue = new MatchmakingQueue();
    const onChainCheck = vi.fn().mockResolvedValue(false);
    const deps = makeDeps({ matchmaking: queue, onChainDuelCheck: onChainCheck });

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // Both players checked on-chain
    expect(onChainCheck).toHaveBeenCalledWith(PLAYER_1);
    expect(onChainCheck).toHaveBeenCalledWith(PLAYER_2);

    // createDuel still called
    expect(deps.duelCreator.createDuel).toHaveBeenCalled();
  });

  it('O.2 — player1 already inDuel → saga aborts, compensation clears both players', async () => {
    const queue = new MatchmakingQueue();
    const onChainCheck = vi
      .fn()
      .mockImplementation(async (address: `0x${string}`) => address === PLAYER_1);
    const deps = makeDeps({ matchmaking: queue, onChainDuelCheck: onChainCheck });

    // Put both players in duel state
    await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // createDuel NOT called (check failed before submit step)
    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

    // Both players compensated (inDuel cleared + requeued)
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);
  });

  it('O.3 — player2 already inDuel → saga aborts, compensation clears both players', async () => {
    const queue = new MatchmakingQueue();
    const onChainCheck = vi
      .fn()
      .mockImplementation(async (address: `0x${string}`) => address === PLAYER_2);
    const deps = makeDeps({ matchmaking: queue, onChainDuelCheck: onChainCheck });

    await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);
  });

  it('O.4 — onChainDuelCheck not provided (best-effort) → saga proceeds without check', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    expect(deps.duelCreator.createDuel).toHaveBeenCalled();
  });

  it('O.5 — onChainDuelCheck throws → best-effort: skip check, proceed', async () => {
    const deps = makeDeps();
    // Override with a throwing check (simulates RPC error)
    deps.onChainDuelCheck = vi.fn().mockRejectedValue(new Error('RPC down'));

    const match = makeMatch();
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // Should still call createDuel — RPC failure is best-effort, not fatal
    expect(deps.duelCreator.createDuel).toHaveBeenCalled();
  });
});
