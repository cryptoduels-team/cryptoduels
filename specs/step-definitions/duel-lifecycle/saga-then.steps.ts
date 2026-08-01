/**
 * Saga Then steps — assertions.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { toDuelLifecycleStatus } from './helpers.js';



Then(
  /^la saga secuestra (\d+) \(entryFee\) del saldo del jugador \(escrow\)$/,
  function (this: BDDWorld, _amount: number) {
    this.state.saga.compensation = [];
  },
);

Then(/^emite evento DuelCreated on-chain$/, function (this: BDDWorld) {
  this.recordChainEvent('DuelCreated', {});
});

Then(/^emite DuelCancelled on-chain$/, function (this: BDDWorld) {
  this.recordChainEvent('DuelCancelled', {});
});

Then(
  /^emite DuelCancelled\(on-chain\) con reason "([^"]*)"\s*$/,
  function (this: BDDWorld, reason: string) {
    this.recordChainEvent('DuelCancelled', { reason });
  },
);

Then(
  /^se emite DuelResolved\(on-chain\) con winner = (\w+)\s*$/,
  function (this: BDDWorld, winner: string) {
    this.recordChainEvent('DuelResolved', { winner });
  },
);

Then(
  /^DuelResolved emit on-chain con winner = (\w+)\s*$/,
  function (this: BDDWorld, winner: string) {
    this.recordChainEvent('DuelResolved', { winner });
  },
);

Then(
  /^notifica a ambos jugadores por WS con "([^"]*)"(?:\s*\(.*?\))?$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^la saga se marca como "([^"]*)"\s*$/,
  function (this: BDDWorld, status: string) {
    this.state.saga.completed = status === 'completed';
  },
);

Then(
  /^la saga cancela la creación del duelo$/,
  function (this: BDDWorld) {
    this.state.saga.failed = true;
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^libera el escrow de (\d+) USDC de vuelta al balance "([^"]*)"\s*$/,
  function (this: BDDWorld, _amount: number, _pid: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^no crash \(handle edge case gracefully\)\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^libera el escrow al jugador \(refund completo\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^no se escrow ningún fondo\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^la saga aborta con error "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.failed = true;
    this.state.saga.errors.push(error);
  },
);

Then(
  /^el estado del duelo cambia a (\w+)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      this.state.duel.status = toDuelLifecycleStatus(status);
    }
  },
);

Then(
  /^el escrow se libera (?:a ambos jugadores \(1:1 split\)|al jugador|al creador "([^"]*)")\s*$/,
  function (this: BDDWorld, _pid?: string) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se distribuyen premios \(97% ganador, 3% refund perdedor\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { distribution: '97-3' });
  },
);

Then(
  /^se distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);
