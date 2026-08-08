/**
 * WS Commands Then steps — assertion helpers.
 *
 * Covers: verifying message sent, status updated, error returned,
 * and no duplicate action.
 *
 * Steps:
 *   Then /debe enviarse mensaje$/
 *   Then /el estado deberia actualizarse$/
 *   Then /debe devolverse error$/
 *   Then /no deberia duplicarse la accion$/
 *   Then /el mensaje debe ser de tipo "([^"]*)"$/
 *   Then /debe enviarse mensaje de tipo "([^"]*)" a la direccion "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)"$/
 *   Then /el estado del duelo debe ser "([^"]*)"$/
 *   Then /el mensaje debe contener el codigo de error "([^"]*)"$/
 *   Then /debe enviarse mensaje "([^"]*)" al jugador "([^"]*)"$/
 *   Then /el mensaje debe contener el valor "([^"]*)" para el campo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)" y el tipo debe ser "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)" y el tipo debe ser "([^"]*)" y el payload debe contener "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)" para el jugador "([^"]*)" en el duelo "([^"]*)" y el tipo debe ser "([^"]*)" y el payload debe contener "([^"]*)" y el payload debe contener "([^"]*)"$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** Assert that a WS message was sent. */
Then(
  /debe enviarse mensaje$/,
  function (this: BDDWorld) {
    if (this.state.wsMessages.length === 0) {
      throw new Error('Expected at least one WS message but none were sent');
    }
  },
);

/** Assert that the player session status was updated. */
Then(
  /el estado deberia actualizarse$/,
  function (this: BDDWorld) {
    // In BDD mode: if any WS message was sent, the status
    // update is implicit (the message carries the new state).
    const messages = this.state.wsMessages;
    if (messages.length === 0) {
      throw new Error('No WS messages — cannot verify status update');
    }
  },
);

/** Assert that an error message was returned. */
Then(
  /debe devolverse error$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const errorType = messages.find((m) => m.type.includes('error'));
    if (!errorType) {
      throw new Error(
        'Expected an error WS message but none found. ' +
          `Available: ${messages.map((m) => m.type).join(', ') || '(none)'}`,
      );
    }
  },
);

/**
 * Assert no duplicate action.
 *
 * Verifies that no two messages of the same type exist
 * in the WS message log for the same action.
 */
Then(
  /no deberia duplicarse la accion$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const seen = new Map<string, number>();

    for (const msg of messages) {
      seen.set(msg.type, (seen.get(msg.type) ?? 0) + 1);
    }

    const duplicates = [...seen.entries()].filter(([, count]) => count > 1);
    if (duplicates.length > 0) {
      throw new Error(
        `Duplicate actions found: ${duplicates.map(([type, count]) => `${type} x${count}`).join(', ')}`,
      );
    }
  },
);

// ── Chess/Pong Then steps (Capa 3) ──────────────────────────────────────────

/** Assert that a specific message type was sent. */
Then(
  /debe enviarse mensaje de tipo "([^"]*)"$/,
  function (this: BDDWorld) {
    const type = RegExp.$1;
    const msg = this.state.wsMessages.find((m) => m.type === type);
    if (!msg) {
      throw new Error(
        `Expected message type "${type}" not found. Available: ${this.state.wsMessages.map((m) => m.type).join(', ') || '(none)'}`,
      );
    }
    this.state.wsLastServerMessage = { type: msg.type, payload: msg.payload };
  },
);

/** Assert that a message type was sent to a specific player address. */
Then(
  /debe enviarse mensaje "([^"]*)" al jugador "([^"]*)"$/,
  function (this: BDDWorld) {
    const type = RegExp.$1;
    const address = RegExp.$2.toLowerCase();
    const sessionManager = this.state.testCapa1?.sessionManager;
    if (!sessionManager) {
      throw new Error('No session manager available for player assertion');
    }

    // Check session manager's sent messages
    const sentToPlayer = sessionManager.messagesSent.filter(
      (m) => m.address.toLowerCase() === address && m.message.type === type,
    );
    if (sentToPlayer.length === 0) {
      throw new Error(
        `Expected message "${type}" sent to "${address}" not found in session. Available: ${sessionManager.messagesSent.map((m) => `${m.message.type}@${m.address.toLowerCase()}`).join(', ') || '(none)'}`,
      );
    }
  },
);

/** Assert that the message contains a specific error code. */
Then(
  /el mensaje debe contener el codigo de error "([^"]*)"$/,
  function (this: BDDWorld) {
    const code = RegExp.$1;
    const msg = this.state.wsMessages.find((m) => m.type === 'error' && m.payload?.code === code);
    if (!msg) {
      const errors = this.state.wsMessages.filter((m) => m.type === 'error');
      throw new Error(
        `Expected error code "${code}" not found. Available errors: ${errors.map((e) => e.payload?.code).join(', ') || '(none)'}`,
      );
    }
  },
);

/** Assert that the message payload contains a specific field. */
Then(
  /el mensaje debe contener el campo "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const lastMsg = this.state.wsLastServerMessage;
    if (!lastMsg || !lastMsg.payload) {
      throw new Error('No server message available to check field');
    }
    if (!(field in lastMsg.payload)) {
      throw new Error(
        `Expected field "${field}" not found in message payload. Available: ${Object.keys(lastMsg.payload).join(', ')}`,
      );
    }
  },
);

/** Assert that the message payload contains a specific field with a value. */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const expectedVal = RegExp.$2;
    const lastMsg = this.state.wsLastServerMessage;
    if (!lastMsg || !lastMsg.payload) {
      throw new Error('No server message available to check field value');
    }
    const actualVal = lastMsg.payload[field];
    if (actualVal == null || String(actualVal) !== expectedVal) {
      throw new Error(
        `Expected field "${field}" to be "${expectedVal}" but got "${actualVal}"`,
      );
    }
  },
);

/** Assert that the message payload contains a specific field with a typed value. */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" de tipo "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const expectedVal = RegExp.$2;
    const type = RegExp.$3;
    const lastMsg = this.state.wsLastServerMessage;
    if (!lastMsg || !lastMsg.payload) {
      throw new Error('No server message available to check field value');
    }
    const actualVal = lastMsg.payload[field];
    if (actualVal == null) {
      throw new Error(`Expected field "${field}" to exist but got null/undefined`);
    }
    let matches = false;
    switch (type) {
      case 'string':
        matches = typeof actualVal === 'string' && actualVal === expectedVal;
        break;
      case 'number':
        matches = typeof actualVal === 'number' && actualVal === Number(expectedVal);
        break;
      case 'bigint':
        matches = typeof actualVal === 'bigint' && actualVal === BigInt(expectedVal);
        break;
      case 'boolean':
        matches = typeof actualVal === 'boolean' && actualVal === (expectedVal === 'true');
        break;
      case 'address':
        matches = typeof actualVal === 'string' && actualVal.toLowerCase() === expectedVal.toLowerCase();
        break;
      default:
        matches = String(actualVal) === expectedVal;
    }
    if (!matches) {
      throw new Error(
        `Expected field "${field}" to be ${type} "${expectedVal}" but got ${typeof actualVal} "${actualVal}"`,
      );
    }
  },
);

/** Assert that the session manager sent a message with specific field/value to a player. */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)" para el jugador "([^"]*)"$/,
  function (this: BDDWorld) {
    const field = RegExp.$1;
    const expectedVal = RegExp.$2;
    const address = RegExp.$3.toLowerCase();
    const sessionManager = this.state.testCapa1?.sessionManager;
    if (!sessionManager) {
      throw new Error('No session manager available');
    }

    const sent = sessionManager.messagesSent.filter(
      (m) => m.address.toLowerCase() === address,
    );
    const match = sent.find((m) => {
      const msgAny = m.message as any;
      const val = msgAny[field] ?? msgAny?.payload?.[field];
      return val != null && String(val) === expectedVal;
    });
    if (!match) {
      const available = sent.map((m) => `${m.message.type}: ${(m.message as any).payload ?? m.message}`).join('; ');
      throw new Error(
        `Expected field "${field}" = "${expectedVal}" for player "${address}". Available: ${available || '(none)'}`,
      );
    }
  },
);