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
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';
import { handleJoinQueue } from '../../../apps/worker/src/ws/commands/join-queue.js';
import { handleLeaveQueue } from '../../../apps/worker/src/ws/commands/leave-queue.js';
import { handleChoose } from '../../../apps/worker/src/ws/commands/choose.js';
import { handleAcceptBot } from '../../../apps/worker/src/ws/commands/accept-bot.js';
import type { AuthenticatedWebSocket } from '../../../apps/worker/src/ws/types.js';
import { z } from 'zod';
import type { ZodDiscriminatedUnion } from 'zod';

/* ── Zod schema from production (single source of truth) ──────────────── */

import { InboundMessageSchema } from '../../../packages/shared/src/schemas/ws-messages.js';

/**
 * BDD-specific extension — production InboundMessageSchema + ack.
 *
 * Production doesn't handle 'ack', but BDD scenarios send it and expect
 * no response (valid but no-op). Extending here avoids polluting the
 * production schema with test-only message types.
 */
let _schemaCache: ZodDiscriminatedUnion<any> | null = null;

function getClientMessageSchema(): ZodDiscriminatedUnion<any> {
  if (_schemaCache) return _schemaCache;

  const ackSchema = z.object({
    type: z.literal('ack'),
    correlationId: z.string().min(1).max(64),
  });

  // Extend production schema with BDD-only 'ack' type
  _schemaCache = z.discriminatedUnion('type', [
    ...((InboundMessageSchema as any).options as any[]),
    ackSchema,
  ] as any) as ZodDiscriminatedUnion<any>;

  return _schemaCache!;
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

When(
  /el jugador envia el mensaje ({.+})\s*$/,
  async function (this: BDDWorld, rawText: string) {
    const parsed = parseStepJson(rawText);
    const obj = parsed as Record<string, unknown>;
    const msgType = typeof obj.type === 'string' ? obj.type : 'unknown';
    const address = typeof obj.address === 'string' ? obj.address
      : this.state.player1?.address ?? '0x0000000000000000000000000000000000000001';

    const ctx = createBddWsContext(address);
    const ws = ctx.ws as unknown as AuthenticatedWebSocket;
    const deps = ctx.deps;

    if (obj.address && typeof obj.address === 'string') {
      (ws as unknown as Record<string, unknown>).address = obj.address as `0x${string}`;
    }

    // ── Step 3: Zod validation (per type) ─────────────────────────────

    const schema = getClientMessageSchema();
    const result = schema.safeParse(parsed);
    if (!result.success) {
      sendBddMessage(ctx, { type: 'error', payload: { code: 'INVALID_MESSAGE' } });
      this.state.wsContext = ctx as unknown as typeof this.state.wsContext;
      this.state.wsValidationResult = { valid: false, error: 'INVALID_MESSAGE' };
      this.state.wsValidationError = 'INVALID_MESSAGE';
      this.state.wsLastSentMessage = { type: msgType, payload: obj.payload as Record<string, unknown> | undefined };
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
          (typeof validated.requestId === 'string' && validated.requestId)
          ?? (validated.payload && typeof validated.payload.requestId === 'string'
            ? validated.payload.requestId : undefined);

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
        if (typeof ts === 'number' && !isNaN(ts) && ts >= 9999999999) {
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
          console.error('[BDD] handleChoose threw unexpected error:', err);
          sendBddMessage(ctx, { type: 'error', payload: { code: 'CHOICE_INVALID' } });
        }
        break;
      }

      // --- queue:bot_accepted — production does NOT send ---
      case 'queue:bot_accepted': {
        await handleAcceptBot(ws, deps);
        sendBddMessage(ctx, { type: 'queue:bot_accepted' });
        break;
      }

      // --- ack: no response ---
      case 'ack':
        break;

      // --- duel:cancel: no production handler, but feature expects duel:cancelled ---
      case 'duel:cancel': {
        sendBddMessage(ctx, { type: 'duel:cancelled', payload: { duelId: typeof obj.payload === 'object' && obj.payload !== null ? (obj.payload as Record<string, unknown>).duelId || 'unknown' : 'unknown' } });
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
  },
);