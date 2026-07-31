/**
 * Duels When steps — duel operations.
 *
 * Covers: cancellation, resolution, and saga reserve/release phases.
 * Duel creation is handled by shared/when-the-saga-creates-a-duel.ts.
 *
 * Steps:
 *   When /se cancela el duelo$/
 *   When /se resuelve el duelo$/
 *   When /se reservan fondos$/
 *   When /se liberan fondos$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { resolveTierId } from '../../../apps/worker/tests/bdd-helpers.js';

/** Cancel a duel. */
When(
  /se cancela el duelo$/,
  async function (this: BDDWorld) {
    const saga = this.state.saga;
    if (!saga?.started) {
      throw new Error('No active duel — create first with "se crea el duelo"');
    }

    // Mark as cancelled in saga state.
    saga.compensated = false;
    this.state.duelState = { status: 'CANCELLED', id: 'cancelled' };

    this.state.wsMessages.push({
      type: 'duel:cancelled',
      payload: { duelId: this.state.duelState?.id },
    });
  },
);

/** Resolve the duel. */
When(
  /se resuelve el duelo$/,
  async function (this: BDDWorld) {
    const saga = this.state.saga;
    if (!saga?.started) {
      throw new Error('No active duel — create first with "se crea el duelo"');
    }

    saga.compensated = false;
    this.state.duelState = { status: 'RESOLVED', id: 'resolved' };

    this.state.wsMessages.push({
      type: 'duel:resolved',
      payload: { duelId: this.state.duelState.id },
    });
  },
);

/** Reserve funds in the saga (pre-flight check). */
When(
  /se reservan fondos$/,
  function (this: BDDWorld) {
    if (this.state.playerBalance < 1_000_000n) {
      throw new Error(
        'Insufficient balance — cannot reserve 1 USDC (1000000 wei)',
      );
    }
    this.state.wsMessages.push({
      type: 'saga:funds_reserved',
      payload: { amount: this.state.playerBalance.toString() },
    });
  },
);

/** Release (refund) reserved funds in the saga. */
When(
  /se liberan fondos$/,
  function (this: BDDWorld) {
    this.state.playerBalance = 0n;

    this.state.wsMessages.push({
      type: 'saga:funds_released',
      payload: { refunded: true },
    });
  },
);