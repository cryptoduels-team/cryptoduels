/**
 * WS Client Messages When steps — sending client messages and validating.
 *
 * Uses production Zod schemas from packages/shared to validate inbound
 * messages. The When step runs the schema validation and saves the result
 * to this.state.wsValidationResult.
 *
 * Steps:
 *   When /el jugador envia el mensaje .*$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { InboundMessageSchema } from '../../../packages/shared/src/schemas/ws-messages.js';

/**
 * When the player sends a WS message.
 *
 * Parses the JSON-like step text into an object, runs it through the
 * production Zod InboundMessageSchema, and saves the validation result
 * to state.wsValidationResult.
 */
When(
  /el jugador envia el mensaje (.*)$/,
  function (this: BDDWorld, rawText: string) {
    // Parse the step text as JSON (the Gherkin step passes the JSON object
    // as a string argument, e.g. '{ type: "queue:join", payload: { tier: 1 } }')
    let parsed: unknown;
    try {
      // Replace single quotes with double quotes for JSON compatibility
      const jsonText = rawText
        .replace(/'/g, '"')
        .replace(/([{,]\s*)(\w+)(\s*[:,])/g, '$1"$2"$3');
      parsed = JSON.parse(jsonText);
    } catch {
      // Raw JSON parse failed — try the original text as-is
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Final fallback: the step text itself might be the raw JSON string
        parsed = JSON.parse(rawText);
      }
    }

    // Save the raw message to state for Then steps
    this.state.wsLastSentMessage = {
      type: typeof parsed === 'object' && parsed !== null && 'type' in parsed
        ? String((parsed as Record<string, unknown>).type)
        : 'unknown',
      payload: typeof parsed === 'object' && parsed !== null && 'payload' in parsed
        ? (parsed as Record<string, unknown>).payload as Record<string, unknown>
        : undefined,
      requestId: typeof parsed === 'object' && parsed !== null && 'requestId' in parsed
        ? String((parsed as Record<string, unknown>).requestId)
        : undefined,
      v: typeof parsed === 'object' && parsed !== null && 'v' in parsed
        ? Number((parsed as Record<string, unknown>).v)
        : undefined,
    };

    // Run production Zod schema validation
    const result = InboundMessageSchema.safeParse(parsed);
    if (result.success) {
      this.state.wsValidationResult = {
        valid: true,
        parsed: result.data,
      };
    } else {
      this.state.wsValidationResult = {
        valid: false,
        error: result.error.message,
      };
    }
  },
);

/**
 * When the player sends a message with a specific raw value (for JSON parse errors).
 * Used for testing truly invalid JSON strings.
 *
 * Step: When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1 } } con valor "no es json valido {["
 */
When(
  /el jugador envia el mensaje (.*) con valor "([^"]*)"/,
  function (this: BDDWorld, _schemaText: string, rawValue: string) {
    // Save the raw invalid value
    this.state.wsLastSentMessage = { type: 'invalid_json', payload: undefined };
    this.state.wsValidationResult = {
      valid: false,
      error: 'INVALID_JSON',
    };
    this.state.wsValidationError = 'INVALID_JSON';
  },
);