/**
 * Shared WebSocket message schemas for CryptoDuels.
 *
 * Both worker (inbound validation) and frontend (outbound building)
 * consume these schemas. Moving them to shared ensures a single source
 * of truth for message types, versions, and field constraints.
 *
 * Boundary: Worker uses safeParse (inbound), frontend uses parse in tests.
 */

import { z } from 'zod';
import { isUlid } from '../lib/ulid.js';
import { SKILL_GAME_TYPES } from '../types/duel.js';
import { WsErrorCode } from '../types/ws-error-codes.js';

/**
 * Skill-game preselection — accepts only CHESS (3) or PONG (4).
 * Zod 4 `z.literal(readonlyTuple)` preserves the literal union from the
 * constant, so `z.infer<typeof SKILL_GAME_TYPE>` is `3 | 4`.
 */
export const SKILL_GAME_TYPE = z.literal(SKILL_GAME_TYPES);

/**
 * BigInt decimal string — validates unsigned decimal integer (no hex, no
 * negatives, no floats). Max 78 chars = uint256 max decimal representation.
 */
export const BigIntDecimal = z
  .string()
  .regex(/^\d+$/, 'must be a decimal integer string')
  .max(78, 'uint256 decimal string too long');

/**
 * ULID string — 26 chars, base32-encoded (Crockford), timestamp-ordered.
 * Used for idempotency keys (correlationId, requestId) on WS messages.
 * See zod-4 SKILL.md §z.ulid().
 */
const ulidField = z.string().ulid('must be a valid ULID v1').max(26);

/**
 * Tolerant correlationId validator for the inbound boundary — accepts a UUID
 * (with or without hyphens) or a ULID.
 *
 * This exists because the worker's inbound gate historically demanded a UUID
 * while other producers emit ULIDs; accepting a superset keeps legacy clients
 * working without tightening either layer to a shape the other rejects.
 *
 * The shape check reuses `isUlid` (single source for the ULID format) plus the
 * UUID pattern the worker used inline.
 */
export const CorrelationId = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(
    (val) => {
      const uuidPattern =
        /^[0-9a-fA-F]{8}[-]?[0-9a-fA-F]{4}[-]?[0-9a-fA-F]{4}[-]?[0-9a-fA-F]{4}[-]?[0-9a-fA-F]{12}$/;
      return uuidPattern.test(val) || isUlid(val);
    },
    {
      message:
        'must be a valid UUID (with or without hyphens) or a ULID (26-char Crockford base32)',
    },
  );

/**
 * Message version field — forward-compatible schema evolution.
 * Default: 1. Clients MAY send `v: 2` in the future for new message formats.
 */
const versionField = z.number().int().min(1).default(1).optional();

/**
 * Base envelope — all WS messages share `type` and optional `v`.
 *
 * @security correlationId is the idempotency key for WS message dedup
 * (Redis SET NX with 5 min TTL). State-mutating messages MUST include it.
 */
export const WsEnvelopeSchema = z.object({
  type: z.string().min(1),
  v: versionField,
  /**
   * Client-generated ULID for deduplication. Same correlationId within
   * the reconnect window (5 min) yields the cached result.
   * Optional for fire-and-forget messages (ping, ack).
   */
  correlationId: ulidField.optional(),
});

// --- Inbound (Client → Server) ---

export const SiweAuthPayloadSchema = z.object({
  message: z.string().min(1).max(2048),
  signature: z.string().min(1).max(256),
});

export const ResumeAuthPayloadSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

export const AuthMessageSchema = z.discriminatedUnion('type', [
  z.object({
    v: versionField,
    type: z.literal('auth:siwe'),
    payload: SiweAuthPayloadSchema,
  }),
  z
    .object({
      v: versionField,
      type: z.literal('auth:resume'),
      payload: ResumeAuthPayloadSchema,
    })
    .extend({ lastSeq: z.number().int().min(0).optional() }),
]);

export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  v: versionField,
  /**
   * Optional ULID for idempotent duel creation. When present, the same
   * correlationId within the reconnect window yields the existing duelId.
   * Clients MAY omit it (the worker dedupes only when present).
   */
  correlationId: ulidField.optional(),
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    /**
     * Skill-game preselection only — the player may pick a skill game (CHESS or PONG)
     * plus a tier. Instant games are never chosen by the player: both players sit in
     * one unified instant bucket and the worker assigns the concrete game once per
     * pair at pair time with `crypto.randomInt` over INSTANT_GAME_TYPES
     * (`apps/worker/src/matchmaking/instant-game-picker.ts`).
     * The field is omitted when the player joins the instant pool.
     */
    gameType: SKILL_GAME_TYPE.optional(),
  }),
});

export const QueueLeaveSchema = z.object({
  type: z.literal('queue:leave'),
  v: versionField,
});

export const DuelChooseSchema = z.object({
  type: z.literal('duel:choose'),
  v: versionField,
  requestId: ulidField,
  payload: z.object({
    duelId: BigIntDecimal,
    choice: z.enum(['CARA', 'CRUZ']),
    timestamp: z.number().int().positive(),
  }),
});

export const DuelCancelSchema = z.object({
  type: z.literal('duel:cancel'),
  v: versionField,
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

export const PingSchema = z.object({
  type: z.literal('ping'),
  v: versionField,
});

// ─── Commit-Reveal Inbound (Client → Server) ───────────────────────

export const CommitRevealSubmitSchema = z.object({
  v: versionField,
  type: z.literal('commit:submit'),
  payload: z.object({
    duelId: BigIntDecimal,
    /** Transaction hash of the on-chain commitChoice call. */
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, 'invalid txHash'),
  }),
});

export const CommitRevealRevealSchema = z.object({
  v: versionField,
  type: z.literal('reveal:submit'),
  payload: z.object({
    duelId: BigIntDecimal,
    /** Transaction hash of the on-chain revealChoice call. */
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, 'invalid txHash'),
  }),
});

/**
 * Discriminated union of all inbound WS messages.
 * Worker uses this for routing: the `type` field selects the schema in O(1).
 */
export const InboundMessageSchema = z.discriminatedUnion('type', [
  AuthMessageSchema,
  QueueJoinSchema,
  QueueLeaveSchema,
  DuelChooseSchema,
  DuelCancelSchema,
  PingSchema,
  CommitRevealSubmitSchema,
  CommitRevealRevealSchema,
]);

export type InboundMessage = z.infer<typeof InboundMessageSchema>;

/**
 * Parse an inbound WS message with safe error handling.
 * Returns a Result type instead of throwing.
 */
export function parseInboundMessage(
  raw: unknown,
): { ok: true; data: InboundMessage } | { ok: false; error: string } {
  const result = InboundMessageSchema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: result.error.message };
}

// --- Outbound (Server → Client) ---

export const QueuePositionUpdateSchema = z.object({
  type: z.literal('queue:position_update'),
  payload: z.object({
    position: z.number().int().min(1),
  }),
});

export const QueueHeartbeatSchema = z.object({
  type: z.literal('queue:heartbeat'),
  payload: z.object({
    queueDepth: z.number().int().min(0),
  }),
});

// ─── Commit-Reveal Outbound (Server → Client) ──────────────────────

export const DuelCommittedSchema = z.object({
  type: z.literal('duel:committed'),
  payload: z.object({
    duelId: BigIntDecimal,
    player: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'invalid hex address'),
  }),
});

export const OpponentCommittedSchema = z.object({
  type: z.literal('opponent:committed'),
  payload: z.object({
    duelId: BigIntDecimal,
    revealDeadlineBlock: z.number().int().positive(),
  }),
});

export const DuelRevealedSchema = z.object({
  type: z.literal('duel:revealed'),
  payload: z.object({
    duelId: BigIntDecimal,
    player: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'invalid hex address'),
  }),
});

export const TimeoutClaimedSchema = z.object({
  type: z.literal('timeout:claimed'),
  payload: z.object({
    duelId: BigIntDecimal,
    winner: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'invalid hex address'),
  }),
});

export const DuelCommittedResolveSchema = z.object({
  type: z.literal('duel:committed:resolve'),
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

/**
 * Discriminated union of all outbound (server → client) WS messages.
 * Frontend uses this for routing: the `type` field selects the schema.
 */
export const OutboundMessageSchema = z.discriminatedUnion('type', [
  QueuePositionUpdateSchema,
  QueueHeartbeatSchema,
  DuelCommittedSchema,
  OpponentCommittedSchema,
  DuelRevealedSchema,
  TimeoutClaimedSchema,
  DuelCommittedResolveSchema,
]);

export type OutboundMessage = z.infer<typeof OutboundMessageSchema>;

// ─── Error Message Schema ───────────────────────────────────────────

/**
 * Error message payload — standardized error code + human message.
 * `code` MUST be one of WsErrorCode values (validated at the WS boundary).
 */
export const WsErrorMessagePayloadSchema = z.object({
  code: z.union([
    z.literal(WsErrorCode.PROTOCOL_ERROR),
    z.literal(WsErrorCode.UNAUTHORIZED),
    z.literal(WsErrorCode.INVALID_MESSAGE),
    z.literal(WsErrorCode.RATE_LIMITED),
    z.literal(WsErrorCode.HEARTBEAT_TIMEOUT),
    z.literal(WsErrorCode.CONNECTION_THROTTLED),
    z.literal(WsErrorCode.ALREADY_IN_QUEUE),
    z.literal(WsErrorCode.ALREADY_IN_DUEL),
    z.literal(WsErrorCode.NOT_IN_QUEUE),
    z.literal(WsErrorCode.QUEUE_FULL),
    z.literal(WsErrorCode.INSUFFICIENT_BALANCE),
    z.literal(WsErrorCode.COOLDOWN_ACTIVE),
    z.literal(WsErrorCode.PAIRING_IN_PROGRESS),
    z.literal(WsErrorCode.AUTH_EXPIRED),
    z.literal(WsErrorCode.AUTH_FAILED),
    z.literal(WsErrorCode.DUEL_NOT_FOUND),
    z.literal(WsErrorCode.CHESS_GAME_NOT_FOUND),
    z.literal(WsErrorCode.PONG_GAME_NOT_FOUND),
    z.literal(WsErrorCode.CHOICE_INVALID),
    z.literal(WsErrorCode.CHOICE_TIMEOUT),
    z.literal(WsErrorCode.INTERNAL_ERROR),
  ]),
  message: z.string().min(1).max(256),
  cid: CorrelationId.optional(),
});

/** Full error envelope — type: 'error', v, ts, cid?, data with typed code. */
export const WsErrorMessageSchema = z.object({
  type: z.literal('error'),
  v: versionField,
  ts: z.number().int().positive().optional(),
  correlationId: ulidField.optional(),
  payload: WsErrorMessagePayloadSchema,
});
