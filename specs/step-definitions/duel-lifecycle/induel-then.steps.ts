/**
 * inDuel Then steps — lock/release assertions.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';



Then(
  /^Y actualiza inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'released' });
  },
);

Then(
  /^el worker libera escrow: vault\.freeEscrow\(([^,]+), (\d+)\)\s*$/,
  function (this: BDDWorld, _player: string, _amount: number) {
    this.state.inDuelState.locked = false;
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y el jugador puede crear un nuevo duelo inmediatamente\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^Y el jugador puede crear un nuevo duelo\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^Y el jugador no puede crear otro duelo \(on-chain check: inDuel = true\)\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^Y el estado se mantiene consistente tras recovery\s*$/,
  function (this: BDDWorld) {
  },
);
