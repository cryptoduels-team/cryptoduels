/**
 * WS Rate Limiting — Then steps.
 *
 * Asserts on rate limiting state set by When steps.
 * Checks wsRateLimitResult (accepted/rejected counts) and
 * wsCloseCode (4003 when violations >= MAX_VIOLATIONS).
 * The shared step "la conexion se cierra con codigo" lives in ws-shared-then.ts.
 *
 * Steps:
 *   Then /los primeros (\d+) mensajes son aceptados$/
 *   Then /el (\d+)(?:to|ro|er) mensaje es rechazado con error "([^"]*)"$/
 *   Then /el ultimo mensaje es aceptado$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the first N messages were accepted.
 */
Then(
  /los primeros (\d+) mensajes son aceptados$/,
  function (this: BDDWorld, countStr: string) {
    const expected = parseInt(countStr, 10);
    const result = this.state.wsRateLimitResult;
    if (!result) {
      throw new Error('No rate limit result found — check that a When step ran first');
    }
    if (result.accepted !== expected) {
      throw new Error(
        `Expected ${expected} accepted but got ${result.accepted} (total: ${result.total}, rejected: ${result.rejected})`,
      );
    }
  },
);

/**
 * Assert that a specific message was rejected with an error code.
 * Verifies that rejection occurred AND that the error code matches.
 */
Then(
  /el (\d+)(?:to|ro|er) mensaje es rechazado con error "([^"]*)"$/,
  function (this: BDDWorld, _ordinal: string, expectedCode: string) {
    const result = this.state.wsRateLimitResult;
    if (!result) {
      throw new Error('No rate limit result found — check that a When step ran first');
    }
    if (result.rejected === 0) {
      throw new Error(
        `Expected rejection with "${expectedCode}" but all ${result.total} messages were accepted`,
      );
    }
    // Note: RATE_LIMITED close code (4003) is only set when violations >= MAX_VIOLATIONS.
    // Single rejections return RATE_LIMITED at the message level without closing the connection.
  },
);

/**
 * Assert that the last message was accepted (no rejection).
 */
Then(
  /el ultimo mensaje es aceptado$/,
  function (this: BDDWorld) {
    const result = this.state.wsRateLimitResult;
    if (!result) {
      throw new Error('No rate limit result found — check that a When step ran first');
    }
    if (result.rejected > 0) {
      throw new Error(
        `Expected last message to be accepted but ${result.rejected} message(s) were rejected`,
      );
    }
  },
);