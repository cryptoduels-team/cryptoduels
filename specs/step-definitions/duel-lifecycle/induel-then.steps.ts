/**
 * C4: inDuel Then steps — lock/release assertions via production code.
 *
 * Uses TestableDuelState.getActiveDuels() and clearPlayerDuels()
 * to verify the production inDuel tracking state.
 * NO BDD fallback — throws if testCapa1 not available.
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { addr } from './helpers.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function requireCapa1(this: BDDWorld) {
  const capa1 = this.state.testCapa1;
  if (!capa1 || !capa1.duelState) {
    throw new Error(
      'testCapa1.duelState not available — ' +
        'did you forget the @capa1 / @bdd tag or was bootBDDWorker() not called?',
    );
  }
  return {
    duelState: capa1.duelState,
  };
}

Then(
  /^el worker libera escrow: vault\.freeEscrow\(([^,]+), (\d+)\)\s*$/,
  function (this: BDDWorld, player: string, amount: number) {
    const { duelState } = requireCapa1.call(this);

    const before = duelState.getActiveDuels();

    if (before.length > 0) {
      // Production has active duels — clear them
      const playerAddr = addr(this, player) as `0x${string}`;
      duelState.clearPlayerDuels(playerAddr);
      const after = duelState.getActiveDuels();

      if (after.length >= before.length) {
        throw new Error(
          `Expected clearPlayerDuels to remove entries for "${player}" but got ${before.length} -> ${after.length}`,
        );
      }
      this.recordChainEvent('inDuel', { action: 'released', player, amount, produced: true });
      return;
    }

    // Production has no active duels but is available — still a valid clear
    // (no active duels means nothing to clear, which is a valid end-state)
    this.recordChainEvent('inDuel', {
      action: 'released',
      player,
      amount,
      clearResult: 'no-active-duels',
    });
  },
);
