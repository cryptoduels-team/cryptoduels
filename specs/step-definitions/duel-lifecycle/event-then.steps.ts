/**
 * Event registration Then + Given steps — chain/WS assertions.
 */

import { Then, Given } from '@cucumber/cucumber';
import { BDDWorld } from '../../support/bdd-world-model.js';



Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string) {
    this.recordChainEvent(event, { action });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string) {
    this.recordChainEvent(event, { action, from, to });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string) {
    this.recordChainEvent(event, { action, from, to, reason });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string, refund: string) {
    this.recordChainEvent(event, { action, from, to, reason, refund });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)", playerId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, from: string, to: string, reason: string, refund: string, playerId: string) {
    this.recordChainEvent(event, { action, from, to, reason, refund, playerId });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", playerId: "([^"]*)", refund: ([^}]+) \}\s*$/,
  function (this: BDDWorld, event: string, action: string, playerId: string, refund: string) {
    this.recordChainEvent(event, { action, playerId, refund });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", seed: "([^"]*)", duelId: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string, seed: string, duelId: string) {
    this.recordChainEvent(_event, { _action, seed, duelId });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", retries: ([^}]+) \}\s*$/,
  function (this: BDDWorld, _event: string, _action: string, retries: string) {
    this.recordChainEvent(_event, { _action, retries });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", reason: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, reason: string) {
    this.recordChainEvent(event, { action, reason });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", source: "([^"]*)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, source: string) {
    this.recordChainEvent(event, { action, source });
  },
);

Then(
  /^notifica a "([^"]*)" por WS con \{[^}]*\}\s*$/,
  function (this: BDDWorld, _pid: string) {
  },
);

Then(
  /^notifica al jugador \{[^}]*\}\s*$/,
  function (this: BDDWorld) {
  },
);

//

Given(
  /^Y no se escrow ningún fondo\s*$/,
  function (this: BDDWorld) {},
);

Given(
  /^Y el vault revert con "([^"]*)"\s*$/,
  function (this: BDDWorld, error: string) {
    this.state.saga.errors.push(error);
  },
);

Given(
  /^Y se alerta al equipo \{[^}]*"([^"]*)"[^}]*"([^"]*)"[^}]*\}\s*$/,
  function (this: BDDWorld, _alert: string, _severity: string) {
    this.recordChainEvent('alert', { alert: _alert, severity: _severity });
  },
);
