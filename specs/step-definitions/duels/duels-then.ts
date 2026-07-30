/**
 * Duels Then steps — assertion helpers.
 *
 * Covers: verifying duel status, fund distribution, VRF request,
 * and cancellation/resolution outcomes.
 *
 * Steps:
 *   Then /el duelo deberia estar activo$/
 *   Then /el duelo deberia resolverse$/
 *   Then /el duelo deberia cancelarse$/
 *   Then /los fondos deberian distribuirse$/
 *   Then /se deberia solicitar VRF$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import type { MatchEventLog } from '../shared/types.js';

/** Assert the duel is in ACTIVE state. */
Then(
  /el duelo deberia estar activo$/,
  function (this: BDDWorld) {
    const duelState = this.state.duelState;
    if (duelState?.status !== 'ACTIVE') {
      throw new Error(
        `Expected duel status ACTIVE but got "${duelState?.status ?? 'none'}"`,
      );
    }
  },
);

/** Assert the duel is in RESOLVED state. */
Then(
  /el duelo deberia resolverse$/,
  function (this: BDDWorld) {
    const duelState = this.state.duelState;
    if (duelState?.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel status RESOLVED but got "${duelState?.status ?? 'none'}"`,
      );
    }
  },
);

/** Assert the duel is in CANCELLED state. */
Then(
  /el duelo deberia cancelarse$/,
  function (this: BDDWorld) {
    const duelState = this.state.duelState;
    if (duelState?.status !== 'CANCELLED') {
      throw new Error(
        `Expected duel status CANCELLED but got "${duelState?.status ?? 'none'}"`,
      );
    }
  },
);

/**
 * Assert that funds were distributed (fee + escrow balance check).
 *
 * In BDD mode: verifies that the player balance reflects a
 * deduction from the entry fee amount.
 */
Then(
  /los fondos deberian distribuirse$/,
  function (this: BDDWorld) {
    const saga = this.state.saga;
    if (!saga?.started) {
      throw new Error('No active saga — cannot verify fund distribution');
    }
    // If the saga started and the duel was not cancelled, the
    // entry fee (minimum 1 USDC) was consumed.
    if (this.state.playerBalance >= 1_000_000n) {
      throw new Error(
        'Expected player balance to be below 1 USDC after distribution',
      );
    }
  },
);

/**
 * Assert that a VRF request was made.
 *
 * In BDD mode: checks that a VRF-related on-chain event was recorded.
 */
Then(
  /se deberia solicitar VRF$/,
  function (this: BDDWorld) {
    const events = this.state.onChainEvents;
    const vrfEvent = events.find(
      (e) => e.type.includes('VRF') || e.type.includes('vrf') || e.type === 'RandomnessRequested',
    );
    if (!vrfEvent) {
      const available = events.map((e) => e.type).join(', ') || '(none)';
      throw new Error(
        `Expected a VRF request event but none found. Available: ${available}`,
      );
    }
  },
);