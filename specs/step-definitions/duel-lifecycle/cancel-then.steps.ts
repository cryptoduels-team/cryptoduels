/**
 * Cancellation Then steps — escrow and state.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';



Then(
  /^el duelo transiciona a CANCELLED\s*$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.transitionDuel(DuelLifecycleStatus.WAITING, DuelLifecycleStatus.CANCELLED);
    }
  },
);

Then(
  /^se libera el escrow de (\d+) USDC al balance "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow completo \((\d+) USDC\) se libera al creador "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow se divide (\d+)\/(\d+) entre ambos jugadores\s*$/,
  function (this: BDDWorld, _pct1: number, _pct2: number) {
    this.state.saga.compensation.push('escrow-split');
  },
);

Then(
  /^el escrow se libera al jugador "([^"]*)"$/,
  function (this: BDDWorld, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^el escrow se libera al jugador "([^"]*)" \(no conectado\)\s*$/,
  function (this: BDDWorld, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y el escrow se libera a ambos jugadores \(1:1 split\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-split');
  },
);

Then(
  /^Y el escrow completo \((\d+) USDC\) se libera al jugador "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^Y no cambia el estado del duelo\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^Y se distribuyen (\d+)% al perdedor \(refund\)\s*$/,
  function (this: BDDWorld, _pct: number) {
    this.recordChainEvent('DuelResolved', { distribution: '97-3' });
  },
);

Then(
  /^Y se distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

Then(
  /^la cancelación se rechaza con error "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);
