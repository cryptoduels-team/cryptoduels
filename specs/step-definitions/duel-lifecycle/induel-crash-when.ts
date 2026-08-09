/**
 * inDuel crash recovery step definitions.
 *
 * Production-first: uses testCapa1 (TestableDuelState, TestableSessionManager)
 * to simulate crash and recovery. NO BDD fallback — throws if testCapa1 not
 * available.
 *
 * Covers the crash → restart → recovery flow for inDuel state persistence.
 */

import { When } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function requireCapa1(world: BDDWorld) {
  const capa1 = world.state.testCapa1;
  if (!capa1 || !capa1.duelState) {
    throw new Error(
      'testCapa1.duelState not available — '
      + 'did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?',
    );
  }
  return {
    duelState: capa1.duelState,
    sessionManager: capa1.sessionManager,
  };
}

// ── When steps ─────────────────────────────────────────────────────────────

When(
  /^el worker crash \(proceso muere\)$/,
  function (this: BDDWorld) {
    const { duelState, sessionManager } = requireCapa1(this);

    // Simulate a crash by clearing in-memory session state only.
    // TestableDuelState is left intact to represent on-chain persistence:
    // the on-chain vault state (inDuel, active duels) cannot be "crashed"
    // because it lives on the blockchain, not in the worker process.
    //
    // In production: process dies → Redis checkpoint survives → sessions lost.
    // The BDD scenario assumes Redis checkpoint was persisted (the Given step
    // already wrote inDuel = true via ensureDuel → TestableDuelState).
    //
    // We intentionally do NOT call duelState.reset() here — the duels
    // persist exactly as they would on-chain after a process crash.

    // Clear all sessions (simulates session map lost on crash)
    if (sessionManager) {
      sessionManager.closeAll(0, 'crash');
    }

    // Record the crash event for BDD assertions
    this.recordChainEvent('worker_crash', {
      action: 'process-died',
      sessionsLost: true,
      duelStatePersisted: true,
    });

    // Mark that recovery is needed — inDuel persists (on-chain)
    this.state.inDuelState.locked = true;
    this.state.inDuelState.source = 'redis';
  },
);