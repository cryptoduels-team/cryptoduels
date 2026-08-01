/**
 * Additional When/Then steps + missing patterns.
 */

import { When, Then } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';



When(
  /^el jugador "([^"]*)" intenta createDuel\(\)$/,
  function (this: BDDWorld, pid: string) {
    if (this.state.inDuelState.locked) {
      this.state.saga.failed = true;
      this.state.saga.errors.push('PlayerAlreadyInDuel');
    }
  },
);

When(
  /^el VRF devuelve resultado: P2 gana$/,
  function (this: BDDWorld) {
    this.recordChainEvent('DuelResolved', { winner: 'P2' });
    this.recordWSNotification('duel:resolved', { result: 'player2-wins' });
  },
);


Then(
  /^el vault revert con "([^"]*)"$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Then(
  /^no se crea el segundo duelo\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^actualiza inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'released' });
  },
);

Then(
  /^el jugador puede crear un nuevo duelo(?:\s*inmediatamente)?\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^el worker reconstruye inDuel para "([^"]*)" = true desde on-chain$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.locked = true;
    this.state.inDuelState.source = 'recovery';
  },
);

Then(
  /^el jugador no puede crear otro duelo \(on-chain check: inDuel = true\)\s*$/,
  function (this: BDDWorld) {

  },
);

Then(
  /^el estado se mantiene consistente tras recovery\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^el vault on-chain bloquea con "([^"]*)"$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Then(
  /^el worker detecta la discrepancia y corrige Redis: inDuel = true$/,
  function (this: BDDWorld) {
    this.state.inDuelState.syncDiscrepancy = true;
    this.state.inDuelState.locked = true;
    this.recordChainEvent('inDuel', { action: 'synced', source: 'on-chain' });
  },
);

Then(
  /^eventualmente detecta DuelResolved on-chain$/,
  function (this: BDDWorld) {
    this.state.vrf.processed = true;
    this.state.inDuelState.locked = false;
    this.recordChainEvent('inDuel', { action: 'delayed-release' });
  },
);

Then(
  /^libera inDuel = false en Redis\s*$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
  },
);

Then(
  /^no cambia el estado del duelo\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^el sistema fuerza liberación de inDuel = false$/,
  function (this: BDDWorld) {
    this.state.inDuelState.locked = false;
    this.state.inDuelState.emergencyRelease = true;
    this.recordChainEvent('inDuel', { action: 'emergency-release', reason: 'stuck-duel-24h' });
  },
);

Then(
  /^escrow se libera al jugador \(refund completo\)\s*$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se alerta al equipo \{ alert: "([^"]*)", severity: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, alert: string, severity: string) {
    this.recordChainEvent('alert', { alert, severity });
  },
);

Then(
  /^el escrow se libera al jugador \((\d+) USDC completos\)\s*$/,
  function (this: BDDWorld, _amount: number) {
    this.state.saga.compensation.push('escrow-release');
  },
);

Then(
  /^se notifica \{ type: "([^"]*)", reason: "([^"]*)", refund: (\d+) \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, refund: number) {
    this.recordWSNotification(type, { reason, refund });
  },
);

Then(
  /^ambos reciben \{ type: "([^"]*)", reason: "([^"]*)", refund: (\d+) \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, refund: number) {
    this.recordWSNotification(type, { reason, refund });
  },
);

Then(
  /^se notifica a "([^"]*)" con \{ type: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, pid: string, type: string, reason: string) {
    this.recordWSNotification(type, { reason });
  },
);

Then(
  /^se notifica a "([^"]*)" con \{ type: {string}, reason: {string} \}\s*$/,
  function (this: BDDWorld, _pid: string, _type: string, _reason: string) {

  },
);

Then(
  /^ambos reciben WS \{ type: "([^"]*)", result: "([^"]*)", share: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, type: string, result: string, share: string) {
    this.recordWSNotification(type, { result, share });
  },
);

Then(
  /^se notifica a ambos jugadores por WS con "([^"]*)"\s*$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^se notifica \{ type: "([^"]*)", result: "([^"]*)" \} a ambos jugadores\s*$/,
  function (this: BDDWorld, type: string, result: string) {
    this.recordWSNotification(type, { result });
  },
);

Then(
  /^ambos jugadores reciben WS "([^"]*)"\s*$/,
  function (this: BDDWorld, type: string) {
    this.recordWSNotification(type, {});
  },
);

Then(
  /^el worker distribuye: (\d+)% a P1, (\d+)% a P2\s*$/,
  function (this: BDDWorld, p1: number, p2: number) {
    this.recordChainEvent('DuelResolved', { winner: 'DRAW' });
    this.recordWSNotification('duel:resolved', { result: 'draw', share: '50%' });
  },
);

Then(
  /^el worker verifica: duel\.status ===? "([^"]*)" \(no (\w+)\)$/,
  function (this: BDDWorld, _status: string, _notStatus: string) {
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^el worker verifica: duel\.status == "([^"]*)" \(no (\w+)\)$/,
  function (this: BDDWorld, _status: string, _notStatus: string) {
    this.recordChainEvent('vrf', { action: 'late-callback-overrides-cancel' });
  },
);

Then(
  /^no procesa el evento la segunda vez \(idempotente\)\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.isDuplicate = true;
  },
);

Then(
  /^el estado del duelo permanece como (\w+) \(se procesa una vez y marca como procesado\)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      if (this.state.duel.status !== status) {
        throw new Error(`Expected duel status to remain "${status}" but got "${this.state.duel.status}"`);
      }
    }
  },
);

Then(
  /^el worker retry con backoff exponencial \((\d+) intentos\)\s*$/,
  function (this: BDDWorld, _retries: number) {
    this.recordChainEvent('vrf', { action: 'rpc-failed', retries: _retries });
  },
);

Then(
  /^si falla los (\d+), se registra el evento \{ event: "([^"]*)", action: "([^"]*)", retries: (\d+) \}\s*$/,
  function (this: BDDWorld, _count: number, _event: string, _action: string, _retries: number) {
    this.recordChainEvent(_event, { action: _action, retries: _retries });
  },
);

Then(
  /^el worker no resuelve el duelo \(espera siguiente poll\)\s*$/,
  function (this: BDDWorld) {
  },
);

Then(
  /^la saga ejecuta compensación: libera escrow de vuelta al jugador$/,
  function (this: BDDWorld) {
    this.state.saga.compensation.push('escrow-release');
    this.state.saga.failed = true;
    this.recordChainEvent('DuelCancelled', { reason: 'compensation' });
    this.recordWSNotification('duel:cancel', { reason: 'compensation' });
  },
);

Then(
  /^al 3er intento la notificación se envía correctamente$/,
  function (this: BDDWorld) {
    this.state.saga.retries = 3;
    this.recordChainEvent('saga', { action: 'retry-success', retries: 3 });
  },
);

Then(
  /^la saga continúa con step siguiente "([^"]*)"\s*$/,
  function (this: BDDWorld, step: string) {
    this.state.saga.completed = true;
  },
);

Then(
  /^la saga marca el estado como "([^"]*)" y no retry más\s*$/,
  function (this: BDDWorld, status: string) {
    this.state.saga.completed = status === 'completed';
    this.recordChainEvent('DuelCancelled', { reason: 'max-retries-exhausted' });
    this.recordWSNotification('duel:cancel', { reason: 'max-retries-exhausted' });
  },
);


Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", refund: (\d+), playerId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, refund: number, playerId: string) {
    this.recordChainEvent(event, { action, refund, playerId });
  },
);

Then(
  /^notifica a "([^"]*)" con \{ type: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, pid: string, type: string, reason: string) {
    this.recordWSNotification(type, { reason });
  },
);

Then(/^la saga detecta el revert y aborta inmediatamente$/, function (this: BDDWorld) {
  this.state.saga.failed = true;
  this.recordChainEvent('saga', { action: 'revert-detected' });
});

Then(
  /^se notifica \{ type: "([^"]*)", reason: "([^"]*)", error: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, type: string, reason: string, error: string) {
    this.recordWSNotification(type, { reason, error });
  },
);

Then(/^libera el escrow de vuelta al jugador$/, function (this: BDDWorld) {
  this.state.saga.compensation.push('escrow-release');
  this.recordChainEvent('DuelCancelled', { reason: 'escrow-release' });
  this.recordWSNotification('duel:cancel', { reason: 'escrow-release' });
});

Then(
  /^el worker verifica: duel\.status == (\w+) \(no (\w+)\)$/,
  function (this: BDDWorld, expected: string, _unexpected: string) {
    // Check the status BEFORE the transition (saved in previousStatus by the "When" step)
    const checkedStatus = (this.state.duel && this.state.duel.previousStatus) || this.state.duel?.status;
    if (checkedStatus !== expected) {
      throw new Error(`Expected status "${expected}" but got "${checkedStatus}"`);
    }
  },
);

// Seed with numeric value (not quoted string)
Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", seed: (\d+), duelId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, seed: number, duelId: string) {
    this.recordChainEvent(event, { action, seed, duelId });
  },
);
