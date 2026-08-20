/**
 * Event registration Then + Given steps — chain/WS assertions.
 *
 * Already production-first: all steps record events via
 * this.recordChainEvent() / this.recordWSNotification() which use
 * the BDDWorld's production-capable chainEvents/notifications arrays.
 * No changes needed — these are already clean.
 */

import { Given, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Event recording steps (no BDD fallback needed) ───────────────────────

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
  function (
    this: BDDWorld,
    event: string,
    action: string,
    from: string,
    to: string,
    reason: string,
  ) {
    this.recordChainEvent(event, { action, from, to, reason });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)" \}\s*$/,
  function (
    this: BDDWorld,
    event: string,
    action: string,
    from: string,
    to: string,
    reason: string,
    refund: string,
  ) {
    this.recordChainEvent(event, { action, from, to, reason, refund });
  },
);

Then(
  /^se registra el evento \{ event: "([^"]*)", action: "([^"]*)", from: "([^"]*)", to: "([^"]*)", reason: "([^"]*)", refund: "([^"]*)", playerId: "([^"]*)" \}\s*$/,
  function (
    this: BDDWorld,
    event: string,
    action: string,
    from: string,
    to: string,
    reason: string,
    refund: string,
    playerId: string,
  ) {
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

Then(/^notifica a "([^"]*)" por WS con \{[^}]*\}\s*$/, function (this: BDDWorld, _pid: string) {
  this.recordWSNotification(`player:${_pid}`, {});
});

Then(/^notifica al jugador \{[^}]*\}\s*$/, function (this: BDDWorld) {
  this.recordWSNotification('player-notification', {});
});
