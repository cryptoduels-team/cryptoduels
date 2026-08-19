/**
 * Tests for TestableDuelState — thin wrapper around production DuelStateManager.
 *
 * A4.1–A4.6: add, resolve, cancel, query, clear, reset.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B } from '../src/__tests__/factories/constants.js';
import { TestableDuelState } from './bdd-testable-duel-state.js';

describe('TestableDuelState', () => {
  let state: TestableDuelState;

  beforeEach(() => {
    state = new TestableDuelState();
  });

  // A4.1: addDuel
  it('A4.1 — addDuel() registers a duel, getDuel() returns it', () => {
    state.addDuel('DUEL-00001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);

    const duel = state.getDuel('DUEL-00001');
    expect(duel).toBeDefined();
    expect(duel?.status).toBe('ACTIVE');
    expect(duel?.player1).toBe(PLAYER_A);
    expect(duel?.player2).toBe(PLAYER_B);
  });

  // A4.2: trackedCount
  it('A4.2 — trackedCount reflects number of tracked duels', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.addDuel('DUEL-002', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);

    expect(state.trackedCount).toBe(2);
  });

  // A4.3: resolveDuel transitions ACTIVE → RESOLVED
  it('A4.3 — resolveDuel() sets winner and status to RESOLVED', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.resolveDuel('DUEL-001', PLAYER_A, 42n);

    const duel = state.getDuel('DUEL-001');
    expect(duel?.status).toBe('RESOLVED');
    expect(duel?.winner).toBe(PLAYER_A);
    expect(duel?.seed).toBe(42n);
  });

  // A4.4: resolveDuel on unknown duel is a no-op
  it('A4.4 — resolveDuel() on unknown duelId is a no-op', () => {
    state.resolveDuel('DUEL-999', PLAYER_A, 42n);
    expect(state.trackedCount).toBe(0);
  });

  // A4.5: cancelDuel
  it('A5 — cancelDuel() sets status to CANCELLED', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.cancelDuel('DUEL-001');

    const duel = state.getDuel('DUEL-001');
    expect(duel?.status).toBe('CANCELLED');
  });

  // A4.6: getActiveDuels
  it('A4.6 — getActiveDuels() returns only ACTIVE duels', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.addDuel('DUEL-002', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.resolveDuel('DUEL-001', PLAYER_A, 42n);

    const active = state.getActiveDuels();
    expect(active).toHaveLength(1);
    expect(active[0].duelId.toString()).toBe('DUEL-002');
  });

  // A4.7: clearPlayerDuels
  it('A4.7 — clearPlayerDuels() removes only ACTIVE duels for a player', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.addDuel('DUEL-002', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.resolveDuel('DUEL-001', PLAYER_A, 42n);

    state.clearPlayerDuels(PLAYER_A);

    // DUEL-001 was already resolved — only DUEL-002 (ACTIVE) gets cleared
    expect(state.trackedCount).toBe(1);
    expect(state.getDuel('DUEL-002')).toBeUndefined();
    // DUEL-001 still tracked (resolved)
    expect(state.getDuel('DUEL-001')).toBeDefined();
  });

  // A4.8: pendingVrfCount
  it('A4.8 — pendingVrfCount is 0 when no VRF requests tracked', () => {
    expect(state.pendingVrfCount).toBe(0);
  });

  // A4.9: reset clears everything
  it('A4.9 — reset() clears all state', () => {
    state.addDuel('DUEL-001', PLAYER_A, PLAYER_B, COIN_FLIP, 1, 1_000_000n);
    state.resolveDuel('DUEL-001', PLAYER_A, 42n);

    state.reset();

    expect(state.trackedCount).toBe(0);
    expect(state.pendingVrfCount).toBe(0);
    expect(state.getActiveDuels()).toHaveLength(0);
  });
});
