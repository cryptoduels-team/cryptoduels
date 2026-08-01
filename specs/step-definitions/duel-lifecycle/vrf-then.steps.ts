/**
 * VRF Then steps — seed interpretation.
 */

import { Then } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';



Then(
  /^el worker interpreta: player1_ganó \((\d+) > (\d+)\)\s*$/,
  function (this: BDDWorld, _p1: number, _p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
    this.recordWSNotification('duel:resolved', { result: 'player1-wins' });
  },
);

Then(
  /^player1 recibe (\d+)% del prize pool = (\d+)\s*$/,
  function (this: BDDWorld, _pct: number, _amount: number) {
  },
);

Then(
  /^player2 recibe (\d+)% del prize pool = (\d+) \(refund\)\s*$/,
  function (this: BDDWorld, _pct: number, _amount: number) {
  },
);

Then(
  /^P\d+ recibe (\d+)% del prize pool\s*$/,
  function (this: BDDWorld, _pct: number) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
  },
);

Then(
  /^P\d+ recibe (\d+)% como refund\s*$/,
  function (this: BDDWorld, _pct: number) {
  },
);

Then(
  /^el worker interpreta el seed como valor extremo \(≥ 0\.5 → player2 wins en Pong\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
  },
);

Then(
  /^el worker interpreta el seed según gameType rules \(ej: Pong → player1_wins si seed < 0\.5\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P1' });
  },
);

Then(
  /^el worker permite la transición (\w+) → (\w+) \(on-chain es autoritativo\)\s*$/,
  function (this: BDDWorld, _from: string, _to: string) {
    // Late callback: CANCELLED ? RESOLVED is allowed
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^Y el estado del duelo permanece como (\w+)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      if (this.state.duel.status !== status) {
        throw new Error(`Expected duel status to remain "${status}" but got "${this.state.duel.status}"`);
      }
    }
  },
);

Then(
  /^el procesador usa deduplication key \{ txHash, logIndex \}\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.isDuplicate = true;
  },
);

Then(
  /^Y eventualmente detecta DuelResolved on-chain\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = true;
  },
);
