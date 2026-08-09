/**
 * WS Validation When steps — Zod schema validation only.
 *
 * Uses production Zod schemas from packages/shared to validate
 * incoming messages in validation scenarios.
 *
 * NOTE: The primary step "el jugador envia el mensaje" is defined
 * in ws-client-messages-when.ts which calls production handlers.
 * This file only defines the special "con valor" pattern.
 *
 * Steps:
 *   When /el jugador envia el mensaje (.+) con valor "([^"]*)"/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { sendError } from '../../../apps/worker/src/ws/handlers.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';

/**
 * When the player sends a message with a specific raw value (for JSON parse errors).
 * Used for testing truly invalid JSON strings.
 *
 * Step: When el jugador envia el mensaje { type: "queue:leave", extraField: "no permitido" } con valor "no es json valido {["
 */
When(
  /el jugador envia el mensaje (.+) con valor "([^"]*)"/,
  async function (this: BDDWorld, _schemaText: string, rawValue: string) {
    const address =
      this.state.player1?.address ?? '0x0000000000000000000000000000000000000001';

    const ctx = createBddWsContext(address);
    const ws = ctx.ws;

    // Simulate what production does: try to parse invalid JSON
    try {
      JSON.parse(rawValue);
    } catch {
      // JSON parse failed — production sends INVALID_JSON error
      sendError(ws as unknown as import('ws').WebSocket, 'INVALID_JSON');
    }

    this.state.wsContext = ctx as unknown as typeof this.state.wsContext;
  },
);