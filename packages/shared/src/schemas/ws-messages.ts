/**
 * Shared WebSocket message schemas — the consumed cross-package subset.
 *
 * The worker's canonical inbound wire contract is the `ClientMessageSchema`
 * union in `apps/worker/src/ws/schemas.ts` — no variant count or enumeration is
 * mirrored here, so the header cannot rot out of step with the worker. The
 * worker's real gate
 * (`apps/worker/src/ws/handlers.ts`) safeParses against that union — nothing
 * in production routes through this file (ODD audit-prevention-gates S4:
 * the dead inbound union + parseInboundMessage were deleted 2026-11-21 so
 * this file can no longer drift from the real contract).
 *
 * What remains here and who consumes it:
 * - Field schemas the worker's wire code imports directly:
 *   `CorrelationId`, `SiweAuthPayloadSchema`, `SKILL_GAME_TYPE`, `BigIntDecimal`.
 * - Shared inbound message copies consumed by the worker's contract tests
 *   (`apps/worker/tests/ws-messages.contract.test.ts`): `AuthMessageSchema`,
 *   `QueueJoinSchema`, `QueueLeaveSchema`, `DuelChooseSchema`, `PingSchema`.
 *   These describe the shared wire format (no per-message correlationId,
 *   strict-ULID requestId on `DuelChooseSchema`) — NOT the worker gate.
 * - Queue outbound schemas consumed by the same contract tests:
 *   `QueuePositionUpdateSchema`, `QueueHeartbeatSchema`.
 *
 * Do not add message variants here: if the worker routes a message, its
 * schema belongs in `ClientMessageSchema`.
 */

import { z } from 'zod';
import { isUlid } from '../lib/ulid.js';
import { SKILL_GAME_TYPES } from '../types/duel.js';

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

// --- Inbound (Client → Server) — shared copies; the worker gate is
// ClientMessageSchema in apps/worker/src/ws/schemas.ts ---

export const SiweAuthPayloadSchema = z.object({
  message: z.string().min(1).max(2048),
  signature: z.string().min(1).max(256),
});

/** Internal to this file — used by the auth:resume branch of `AuthMessageSchema`. */
const ResumeAuthPayloadSchema = z.object({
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

export const QueueBotAcceptedSchema = z.object({
  type: z.literal('queue:bot_accepted'),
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

export const PingSchema = z.object({
  type: z.literal('ping'),
  v: versionField,
});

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
