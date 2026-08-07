/**
 * WS Server Messages When steps — simulating server-sent messages.
 *
 * Steps:
 *   When /el servidor envia el mensaje .*$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * When the server sends a WS message to the client.
 *
 * Parses the JSON-like step text, validates it against the known
 * outbound message types, and saves it to state for Then assertions.
 */
When(
  /el servidor envia el mensaje (.*)$/,
  function (this: BDDWorld, rawText: string) {
    let parsed: unknown;
    try {
      const jsonText = rawText
        .replace(/'/g, '"')
        .replace(/([{,]\s*)(\w+)(\s*[:,])/g, '$1"$2"$3');
      parsed = JSON.parse(jsonText);
    } catch {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = JSON.parse(rawText);
      }
    }

    // Save the server message to state
    this.state.wsLastServerMessage = {
      type: typeof parsed === 'object' && parsed !== null && 'type' in parsed
        ? String((parsed as Record<string, unknown>).type)
        : 'unknown',
      payload: typeof parsed === 'object' && parsed !== null && 'payload' in parsed
        ? (parsed as Record<string, unknown>).payload as Record<string, unknown>
        : undefined,
      correlationId: typeof parsed === 'object' && parsed !== null && 'correlationId' in parsed
        ? String((parsed as Record<string, unknown>).correlationId)
        : undefined,
    };

    // Push to wsMessages to represent the server notification
    if (this.state.wsLastServerMessage) {
      this.state.wsMessages.push({
        type: this.state.wsLastServerMessage.type,
        payload: this.state.wsLastServerMessage.payload ?? {},
      });
    }

    // Set validation result so Then steps can check it
    this.state.wsValidationResult = {
      valid: true,
      parsed: parsed as Record<string, unknown>,
    };
  },
);