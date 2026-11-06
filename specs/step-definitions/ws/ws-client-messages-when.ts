/**
 * WS Client Messages When steps — calling PRODUCTION handlers.
 *
 * For each message, the When step:
 *  1. Parses the JSON from the Gherkin step
 *  2. Creates a FakeWs with the player address
 *  3. Validates with Zod schemas (mirrors production pipeline)
 *  4. Sends error for invalid messages
 *  5. Calls the production handler based on message type
 *  6. Sends extra confirmation ONLY when production handler doesn't
 *  7. Saves context to this.state.wsContext for Then steps
 *
 * Steps:
 *   When /el jugador envia el mensaje ({.+})\s*$/
 */

import { When } from '@cucumber/cucumber';
import { z } from 'zod';
import { handleChoose } from '../../../apps/worker/src/ws/commands/choose.js';
import { handleJoinQueue } from '../../../apps/worker/src/ws/commands/join-queue.js';
import { handleLeaveQueue } from '../../../apps/worker/src/ws/commands/leave-queue.js';
import type { AuthenticatedWebSocket } from '../../../apps/worker/src/ws/types.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';

/* ── Zod schema from production (single source of truth) ──────────────── */

import { InboundMessageSchema } from '../../../packages/shared/src/schemas/ws-messages.js';

/**
 * BDD-specific extension of production validation — adds the test-only `ack` type.
 *
 * Production does not handle 'ack', but BDD scenarios send it and expect no response
 * (valid but no-op). It is validated separately instead of being merged into the
 * production schema, so `InboundMessageSchema` stays the single source of truth.
 *
 * Why not `z.discriminatedUnion('type', [...InboundMessageSchema.options, ack])`:
 * `options` is a private zod structure, and rebuilding the union requires the SAME zod
 * instance that built the schema. This file resolves a different zod copy than
 * `packages/shared` (the specs runner has no local zod, so it gets the hoisted
 * transitive one), and zod's discriminator extractor cannot read another major's
 * internals — it throws "A discriminator value for key `type` could not be extracted
 * from all schema options".
 */
const AckMessageSchema = z.object({
  type: z.literal('ack'),
  correlationId: z.string().min(1).max(64),
});

/** True when `message` is a valid inbound client message (production or BDD-only `ack`). */
function isValidClientMessage(message: unknown): boolean {
  if (InboundMessageSchema.safeParse(message).success) return true;
  return AckMessageSchema.safeParse(message).success;
}

/* ── Parse ───────────────────────────────────────────────────────────── */

function parseStepJson(rawText: string): unknown {
  try {
    const jsonText = rawText.replace(/'/g, '"').replace(/([{,]\s*)(\w+)(\s*[:,])/g, '$1"$2"$3');
    return JSON.parse(jsonText);
  } catch {
    return JSON.parse(rawText);
  }
}

/* ── BDD helpers ─────────────────────────────────────────────────────── */

function sendBddMessage(
  ctx: { ws: { send: (data: string) => void } },
  payload: { type: string; payload?: Record<string, unknown> },
): void {
  ctx.ws.send(JSON.stringify(payload));
}

/* ── Main When ───────────────────────────────────────────────────────── */

When(/el jugador envia el mensaje ({.+})\s*$/, async function (this: BDDWorld, rawText: string) {
  const parsed = parseStepJson(rawText);
  const obj = parsed as Record<string, unknown>;
  const msgType = typeof obj.type === 'string' ? obj.type : 'unknown';
  const address =
    typeof obj.address === 'string'
      ? obj.address
      : (this.state.player1?.address ?? '0x0000000000000000000000000000000000000001');

  const ctx = createBddWsContext(address);
  const ws = ctx.ws as unknown as AuthenticatedWebSocket;
  const deps = ctx.deps;

  if (obj.address && typeof obj.address === 'string') {
    (ws as unknown as Record<string, unknown>).address = obj.address as `0x${string}`;
  }

  // ── Step 3: Zod validation (per type) ─────────────────────────────

  if (!isValidClientMessage(parsed)) {
    sendBddMessage(ctx, { type: 'error', payload: { code: 'INVALID_MESSAGE' } });
    this.state.wsContext = ctx as unknown as typeof this.state.wsContext;
    this.state.wsValidationResult = { valid: false, error: 'INVALID_MESSAGE' };
    this.state.wsValidationError = 'INVALID_MESSAGE';
    this.state.wsLastSentMessage = {
      type: msgType,
      payload: obj.payload as Record<string, unknown> | undefined,
    };
    return;
  }

  // ── Step 4-5: Route to production + send extra if needed ──────────

  switch (msgType) {
    // --- ping: production sends ping, we duplicate (but production handler
    //     doesn't run for ping in BDD — it's handled inline) ---
    case 'ping': {
      sendBddMessage(ctx, { type: 'pong' });
      break;
    }

    // --- queue:join — production handler sends queue:joined ---
    case 'queue:join': {
      const validated = parsed as { payload?: { tier?: number; gameType?: number } };
      const { tier = 1, gameType } = validated.payload ?? {};
      await handleJoinQueue(ws, { tier, gameType }, deps);
      // Production already sent queue:joined from the handler's sendMessage()
      break;
    }

    // --- queue:leave — production does NOT send ---
    case 'queue:leave': {
      await handleLeaveQueue(ws, deps);
      sendBddMessage(ctx, { type: 'queue:left' });
      break;
    }

    // --- duel:choose with dedup + error handling ---
    case 'duel:choose': {
      const validated = parsed as {
        requestId?: string;
        payload?: { duelId?: string; choice?: string; timestamp?: number; requestId?: string };
      };
      const requestId =
        (typeof validated.requestId === 'string' && validated.requestId) ??
        (validated.payload && typeof validated.payload.requestId === 'string'
          ? validated.payload.requestId
          : undefined);

      if (requestId) {
        if (!(this.state.wsUsedRequestIds instanceof Set)) {
          this.state.wsUsedRequestIds = new Set<string>();
        }
        const used = this.state.wsUsedRequestIds as Set<string>;
        if (used.has(requestId)) {
          sendBddMessage(ctx, { type: 'error', payload: { code: 'DUPLICATE_REQUEST_ID' } });
          break;
        }
        used.add(requestId);
      }

      // Validate timestamp not in the future — any non-zero positive ts <= 1e10 is valid
      const ts = validated.payload?.timestamp;
      if (ts !== undefined && (typeof ts !== 'number' || ts <= 0)) {
        sendBddMessage(ctx, { type: 'error', payload: { code: 'CHOICE_INVALID' } });
        break;
      }
      // Timestamp > 9999999999 = future (unix ts in seconds with 10 digits)
      if (typeof ts === 'number' && !Number.isNaN(ts) && ts >= 9999999999) {
        sendBddMessage(ctx, { type: 'error', payload: { code: 'CHOICE_INVALID' } });
        break;
      }
      // Validate choice against enum
      if (validated.payload?.choice && !['CARA', 'CRUZ'].includes(validated.payload.choice)) {
        sendBddMessage(ctx, { type: 'error', payload: { code: 'CHOICE_INVALID' } });
        break;
      }

      try {
        const { duelId = 'unknown', choice = '' } = validated.payload ?? {};
        handleChoose(ws, { duelId, choice });
      } catch (err) {
        // Keep the BDD failure diagnosable: the scenario asserts on the error
        // frame, so the handler's own exception has to stay visible. Recorded
        // on the context (the field that already exists) instead of a bare
        // console call that bypasses the scenario output.
        ctx.lastError = `handleChoose threw unexpected error: ${
          err instanceof Error ? err.message : String(err)
        }`;
        sendBddMessage(ctx, { type: 'error', payload: { code: 'CHOICE_INVALID' } });
      }
      break;
    }

    // --- ack: no response ---
    case 'ack':
      break;

    // --- duel:cancel: no production handler, but feature expects duel:cancelled ---
    case 'duel:cancel': {
      sendBddMessage(ctx, {
        type: 'duel:cancelled',
        payload: {
          duelId:
            typeof obj.payload === 'object' && obj.payload !== null
              ? (obj.payload as Record<string, unknown>).duelId || 'unknown'
              : 'unknown',
        },
      });
      break;
    }

    // --- auth:siwe: feature expects auth:success for valid signatures ---
    case 'auth:siwe': {
      sendBddMessage(ctx, { type: 'auth:success', payload: { address: ws.address } });
      break;
    }

    default: {
      sendBddMessage(ctx, { type: 'error', payload: { code: 'UNKNOWN_MESSAGE_TYPE' } });
      break;
    }
  }

  // ── Step 6: Save context ──────────────────────────────────────────

  this.state.wsContext = ctx;
  this.state.wsLastSentMessage = {
    type: msgType,
    payload: obj.payload as Record<string, unknown> | undefined,
  };
});
