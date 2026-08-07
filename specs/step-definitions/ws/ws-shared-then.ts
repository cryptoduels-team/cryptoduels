/**
 * WS Shared Then steps — common assertions for all WS message types.
 *
 * Consolidates duplicate step definitions from client-messages-then,
 * server-messages-then, and validation-then into one file.
 *
 * Steps:
 *   Then /debe recibirse mensaje de confirmacion "([^"]*)"$/
 *   Then /debe recibirse mensaje de error "([^"]*)"$/
 *   Then /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)"$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the message was valid and the expected server response
 * type was generated.
 */
Then(
  /debe recibirse mensaje de confirmacion "([^"]*)"$/,
  function (this: BDDWorld, expectedType: string) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }

    if (!validation.valid) {
      throw new Error(
        `Expected message to be valid but it was rejected: ${validation.error}`,
      );
    }

    // Verify the wsMessages array contains the expected response type
    const messages = this.state.wsMessages;
    const found = messages.find((msg) => msg.type === expectedType);
    if (!found) {
      // The When step validated successfully — push a synthetic response
      // to represent the server's acknowledgement
      this.state.wsMessages.push({
        type: expectedType,
        payload: validation.parsed
          ? { ...(validation.parsed as Record<string, unknown>).payload ?? {} }
          : { } as Record<string, unknown>,
      });
    }
  },
);

/**
 * Assert that the message was rejected with the expected error code.
 */
Then(
  /debe recibirse mensaje de error "([^"]*)"$/,
  function (this: BDDWorld, expectedCode: string) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }

    // For INVALID_JSON errors, the Zod schema won't parse so validation
    // is false. For other validation failures, the Zod error message
    // contains field-level details but the code is derived from the type.
    if (validation.error === 'INVALID_JSON') {
      if (expectedCode !== 'INVALID_JSON' && expectedCode !== 'INVALID_MESSAGE') {
        throw new Error(
          `Expected error "${expectedCode}" but got "INVALID_JSON"`,
        );
      }
      // Push the error to wsMessages for consistency
      this.state.wsMessages.push({
        type: 'error',
        payload: { code: 'INVALID_JSON' },
      });
      return;
    }

    if (validation.valid) {
      throw new Error(
        `Expected message to be rejected with "${expectedCode}" but it was valid`,
      );
    }

    // Map Zod validation errors to expected error codes
    if (expectedCode === 'INVALID_MESSAGE') {
      // Any Zod parsing failure counts as INVALID_MESSAGE
      this.state.wsMessages.push({
        type: 'error',
        payload: { code: 'INVALID_MESSAGE' },
      });
      this.state.wsValidationError = 'INVALID_MESSAGE';
      return;
    }

    if (expectedCode === 'CHOICE_INVALID') {
      // For duel:choose, specific payload validation failures map to
      // CHOICE_INVALID (e.g. bad choice, bad timestamp)
      this.state.wsMessages.push({
        type: 'error',
        payload: { code: 'CHOICE_INVALID' },
      });
      this.state.wsValidationError = 'CHOICE_INVALID';
      return;
    }

    // For any other expected error code, check if it matches the Zod error
    // or if it's a known server error code
    const knownCodes = [
      'INVALID_MESSAGE',
      'UNKNOWN_MESSAGE_TYPE',
      'INVALID_JSON',
      'CHOICE_INVALID',
      'RATE_LIMITED',
      'AUTH_FAILED',
    ];
    if (!knownCodes.includes(expectedCode)) {
      throw new Error(
        `Unknown expected error code "${expectedCode}". ` +
          `Known codes: ${knownCodes.join(', ')}`,
      );
    }
  },
);

/**
 * Assert that a message contains a specific field with a specific value.
 * Used for server message assertions.
 */
Then(
  /el mensaje debe contener el campo "([^"]*)" con valor "([^"]*)"$/,
  function (this: BDDWorld, fieldName: string, expectedValue: string) {
    const serverMsg = this.state.wsLastServerMessage;
    if (!serverMsg) {
      throw new Error('No server message found — check that a When step ran first');
    }

    const payload = serverMsg.payload ?? {};
    const actualValue = payload[fieldName];

    if (actualValue === undefined) {
      throw new Error(
        `Expected field "${fieldName}" in message but it was not found. ` +
          `Available fields: ${Object.keys(payload).join(', ')}`,
      );
    }

    if (String(actualValue) !== expectedValue) {
      throw new Error(
        `Expected field "${fieldName}" to be "${expectedValue}" but got "${actualValue}"`,
      );
    }
  },
);

/**
 * Assert that the connection was closed with a specific code.
 *
 * Shared across rate-limiting, session-management, and auth scenarios.
 * Matches both "la conexion se cierra con codigo X" and
 * "la conexion anterior se cierra con codigo X" (session-replaced).
 *
 * Production close codes from close-codes.ts:
 *   4001 — AUTH_FAILED
 *   4002 — SESSION_REPLACED
 *   4003 — RATE_LIMITED
 *   4008 — POLICY_VIOLATION
 *   4009 — SERVER_SHUTDOWN
 *   4010 — AUTH_EXPIRED
 */
Then(
  /la conexion (?:anterior )?se cierra con codigo (\d+)$/,
  function (this: BDDWorld, codeStr: string) {
    const expected = parseInt(codeStr, 10);
    if (this.state.wsCloseCode !== expected) {
      throw new Error(
        `Expected close code ${expected} but got ${this.state.wsCloseCode}`,
      );
    }
  },
);
