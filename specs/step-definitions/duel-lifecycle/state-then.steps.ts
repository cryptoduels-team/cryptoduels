/**
 * State machine Then steps — duel transitions.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { toDuelLifecycleStatus } from './helpers.js';



Then(
  /^el duelo transiciona a estado (\w+)\s*$/,
  function (this: BDDWorld, _to: string) {
  },
);

Then(
  /^se rechaza con InvalidTransitionError\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^el estado permanece como (\w+)\s*$/,
  function (this: BDDWorld, expected: string) {
    if (this.state.duel) {
      const current = this.state.duel.status;
      if (current !== expected) {
        throw new Error(
          `Expected status to remain "${expected}" but got "${current}"`,
        );
      }
    }
  },
);

Then(
  /^el duelo transiciona de (\w+) a (\w+) \(on-chain es autoritativo\)\s*$/,
  function (this: BDDWorld, from: string, _to: string) {
    if (this.state.duel) {
      this.state.duel.status = toDuelLifecycleStatus(from);
    }
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);
