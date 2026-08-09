/**
 * WS Validation Then steps — validation-specific assertions.
 *
 * Reads validation results from wsContext.ws.messagesSent (FakeSocket)
 * instead of BDD wsValidationResult flags.
 *
 * Steps:
 *   Then /el mensaje es valido$/
 *   Then /el mensaje es rechazado por validacion$/
 *   Then /el tipo de mensaje no esta en el discriminated union$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the message passed Zod validation.
 * Checks wsContext.ws.messagesSent for success messages (no error).
 */
Then(
  /el mensaje es valido$/,
  function (this: BDDWorld) {
    const ctx = this.state.wsContext;
    if (!ctx) {
      throw new Error('No BDD WS context found — check that a When step ran first');
    }

    // If there's an error message in the FakeSocket, validation failed
    const hasError = ctx.ws.messagesSent.some(
      (m) => m.type === 'error',
    );
    if (hasError) {
      const error = ctx.ws.messagesSent.find((m) => m.type === 'error');
      throw new Error(
        `Expected message to be valid but it was rejected: ${error?.payload?.code ?? 'unknown'}`,
      );
    }
  },
);

/**
 * Assert that the message failed Zod validation.
 * Checks wsContext.ws.messagesSent for an error message.
 */
Then(
  /el mensaje es rechazado por validacion$/,
  function (this: BDDWorld) {
    const ctx = this.state.wsContext;
    if (!ctx) {
      throw new Error('No BDD WS context found — check that a When step ran first');
    }

    const error = ctx.ws.messagesSent.find((m) => m.type === 'error');
    if (!error) {
      throw new Error(
        'Expected message to be rejected but no error was sent. ' +
          `Sent messages: ${ctx.ws.messagesSent.map(m => m.type).join(', ') || '(none)'}`,
      );
    }
  },
);

/**
 * Assert that the message type is not in the discriminated union.
 * Checks that the error mentions an unknown type.
 */
Then(
  /el tipo de mensaje no esta en el discriminated union$/,
  function (this: BDDWorld) {
    const ctx = this.state.wsContext;
    if (!ctx) {
      throw new Error('No BDD WS context found — check that a When step ran first');
    }

    const error = ctx.ws.messagesSent.find((m) => m.type === 'error');
    if (!error) {
      throw new Error('Expected message type to be unknown but no error was sent');
    }

    // Check that the error mentions UNKNOWN_MESSAGE_TYPE or similar
    const payload = error.payload as Record<string, unknown> | undefined;
    const code = payload?.code as string | undefined;
    if (code && code !== 'UNKNOWN_MESSAGE_TYPE') {
      throw new Error(
        `Expected UNKNOWN_MESSAGE_TYPE error but got: ${code}`,
      );
    }
  },
);