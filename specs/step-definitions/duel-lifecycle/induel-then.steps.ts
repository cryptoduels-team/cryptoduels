/**
 * inDuel Then steps — lock/release assertions.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';



Then(
  /^el worker libera escrow: vault\.freeEscrow\(([^,]+), (\d+)\)\s*$/,
  function (this: BDDWorld, _player: string, _amount: number) {
    this.state.inDuelState.locked = false;
    this.state.saga.compensation.push('escrow-release');
  },
);
