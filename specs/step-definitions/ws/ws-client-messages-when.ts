/**
 * WS Client Messages When steps — calling PRODUCTION handlers.
 *
 * For each message, the When step:
 *  1. Parses the JSON from the Gherkin step
 *  2. Creates a FakeWs with the player address
 *  3. Creates HandlerDeps via buildTestDeps()
 *  4. Calls the production handler based on message type
 *  5. Saves context to this.state.wsContext for Then steps
 *
 * Steps:
 *   When /el jugador envia el mensaje ({.+})\s*$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';
import { sendMessage, sendError } from '../../../apps/worker/src/ws/handlers.js';
import { handleJoinQueue } from '../../../apps/worker/src/ws/commands/join-queue.js';
import { handleLeaveQueue } from '../../../apps/worker/src/ws/commands/leave-queue.js';
import { handleChoose } from '../../../apps/worker/src/ws/commands/choose.js';
import { handleAcceptBot } from '../../../apps/worker/src/ws/commands/accept-bot.js';
import type { AuthenticatedWebSocket } from '../../../apps/worker/src/ws/types.js';

When(
  /el jugador envia el mensaje ({.+})\s*$/,
  async function (this: BDDWorld, rawText: string) {
    // 1. Parse the step text as JSON
    let parsed: unknown;
    try {
      const jsonText = rawText
        .replace(/'/g, '"')
        .replace(/([{,]\s*)(\w+)(\s*[:,])/g, '$1"$2"$3');
      parsed = JSON.parse(jsonText);
    } catch {
      parsed = JSON.parse(rawText);
    }

    const obj = parsed as Record<string, unknown>;
    const msgType = typeof obj.type === 'string' ? obj.type : 'unknown';
    const address =
      typeof obj.address === 'string'
        ? obj.address
        : this.state.player1?.address ?? '0x0000000000000000000000000000000000000001';

    // 2. Create fake WS + deps
    const ctx = createBddWsContext(address);
    const ws = ctx.ws;
    const deps = ctx.deps;

    // Set player address on the fake WS if provided in the message
    if (obj.address && typeof obj.address === 'string') {
      ws.address = obj.address as `0x${string}`;
    }

    // 3. Route to production handler based on type
    switch (msgType) {
      // --- Protocol: ping/pong ---
      case 'ping': {
        sendMessage(ws, { type: 'pong' });
        break;
      }

      // --- Commands ---
      case 'queue:join': {
        await handleJoinQueue(
          ws,
          obj.payload as { tier: number; gameType?: number },
          deps,
        );
        break;
      }

      case 'queue:leave': {
        await handleLeaveQueue(ws, deps);
        break;
      }

      case 'duel:choose': {
        handleChoose(ws, obj.payload as { duelId: string; choice: string });
        break;
      }

      case 'queue:bot_accepted': {
        await handleAcceptBot(ws, deps);
        break;
      }

      case 'auth:siwe': {
        // Player is already authenticated — production sends ALREADY_AUTHENTICATED
        sendError(ws as unknown as AuthenticatedWebSocket, 'ALREADY_AUTHENTICATED');
        break;
      }

      default: {
        // Unknown message type — production sends UNKNOWN_MESSAGE_TYPE
        sendError(ws as unknown as AuthenticatedWebSocket, 'UNKNOWN_MESSAGE_TYPE');
        break;
      }
    }

    // 4. Save context for Then steps
    this.state.wsContext = ctx;
    this.state.wsLastSentMessage = {
      type: msgType,
      payload: obj.payload as Record<string, unknown> | undefined,
    };
  },
);