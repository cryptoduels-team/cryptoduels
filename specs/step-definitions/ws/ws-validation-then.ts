/**
 * WS Validation Then steps — validation-specific assertions.
 *
 * Shared steps (confirmacion, error, campo) are in ws-shared-then.ts.
 * This file contains only validation-specific assertions.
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
 */
Then(
  /el mensaje es valido$/,
  function (this: BDDWorld) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }
    if (!validation.valid) {
      throw new Error(
        `Expected message to be valid but it was rejected: ${validation.error}`,
      );
    }
  },
);

/**
 * Assert that the message failed Zod validation.
 */
Then(
  /el mensaje es rechazado por validacion$/,
  function (this: BDDWorld) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }
    if (validation.valid) {
      throw new Error('Expected message to be rejected but it was valid');
    }
  },
);

/**
 * Assert that the message type is not in the discriminated union.
 */
Then(
  /el tipo de mensaje no esta en el discriminated union$/,
  function (this: BDDWorld) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }
    if (validation.valid) {
      throw new Error('Expected message type to be unknown but it was valid');
    }
    // Check that the error mentions UNKNOWN_MESSAGE_TYPE
    const error = validation.error ?? '';
    if (!error.includes('Invalid input') && !error.includes('Unrecognized key')) {
      throw new Error(
        `Expected UNKNOWN_MESSAGE_TYPE error but got: ${error}`,
      );
    }
  },
);
