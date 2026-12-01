/**
 * Zod schemas for WebSocket message validation.
 *
 * Every inbound WS message MUST pass Zod safeParse before processing.
 * Server NEVER trusts client-sent values for amounts or outcomes.
 */

import {
  SettleReportPayloadSchema,
  SettleResetPayloadSchema,
} from '@cryptoduels/shared/schemas/settle-messages';
import {
  CorrelationId,
  SiweAuthPayloadSchema,
  SKILL_GAME_TYPE,
} from '@cryptoduels/shared/schemas/ws-messages';
import { z } from 'zod';

/**
 * Message version field — forward-compatible schema evolution.
 * Default: 1. Clients MAY send `v: 2` in the future for new message formats.
 * Server uses version to select the correct schema/handler.
 */
const versionField = z.number().int().min(1).default(1).optional();

/**
 * BigInt decimal string — validates that a string represents a valid unsigned
 * decimal integer (no hex, no negatives, no floats). Used for on-chain uint256
 * values serialized as JSON-safe strings (duelId, entryAmount, seed, etc.).
 * Max 78 chars = uint256 max decimal representation.
 */
const BigIntDecimal = z
  .string()
  .regex(/^\d+$/, 'must be a decimal integer string')
  .max(78, 'uint256 decimal string too long');

// --- Inbound (Client → Server) ---

/**
 * Optional correlationId for client→server messages.
 * When present, the worker deduplicates by playerId:correlationId via Redis
 * SET NX. Clients SHOULD include this on state-mutating messages (queue:join,
 * duel:choose, chess:move, etc.) to prevent duplicate processing on reconnect.
 *
 * @see idempotency-patterns SKILL.md §WebSocket Message Dedup
 */
const optionalCorrelationId = CorrelationId.optional();

// The SIWE payload is the one schema that was byte-identical in both catalogs,
// so it now has a single definition: the shared one, which is the protocol
// contract. The other eight names that appear in both catalogs are NOT
// identical — `shared` carries `v: versionField` and this one carries
// `correlationId`, so they describe different wire formats. Unifying those is a
// protocol change, not a dedupe: see odd/tasks/structural-debt.md L7.
export { SiweAuthPayloadSchema };

export const ResumeAuthPayloadSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

export const AuthMessageSchema = z.discriminatedUnion('type', [
  z.object({
    v: versionField,
    type: z.literal('auth:siwe'),
    correlationId: optionalCorrelationId,
    payload: SiweAuthPayloadSchema,
  }),
  z
    .object({
      v: versionField,
      type: z.literal('auth:resume'),
      correlationId: optionalCorrelationId,
      payload: ResumeAuthPayloadSchema,
    })
    .extend({ lastSeq: z.number().int().min(0).optional() }),
]);

export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: SKILL_GAME_TYPE.optional(),
  }),
});

export const QueueLeaveSchema = z.object({
  type: z.literal('queue:leave'),
  correlationId: optionalCorrelationId,
});

export const QueueBotAcceptedSchema = z.object({
  type: z.literal('queue:bot_accepted'),
  correlationId: optionalCorrelationId,
});

export const DuelChooseSchema = z.object({
  type: z.literal('duel:choose'),
  correlationId: optionalCorrelationId,
  /**
   * Client-generated requestId for deduplication.
   *
   * The worker deduplicates by playerId:requestId via Redis SET NX PX.
   * Recommended client id: UUIDv7 (RFC 9562, May 2024) for time-sortable
   * identifiers. Accepts opaque strings up to 64 chars.
   *
   * @see https://www.rfc-editor.org/rfc/rfc9562.html
   */
  requestId: z.string().min(1).max(64),
  payload: z.object({
    duelId: BigIntDecimal,
    choice: z.enum(['CARA', 'CRUZ']),
    timestamp: z.number().int().positive(),
  }),
});

export const AckSchema = z.object({
  type: z.literal('ack'),
  correlationId: z.string().min(1).max(64),
});

export const PingSchema = z.object({
  type: z.literal('ping'),
  correlationId: optionalCorrelationId,
});

// --- Chess messages ---

export const ChessMoveSchema = z.object({
  type: z.literal('chess:move'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
    move: z.string().min(2).max(10), // UCI or SAN notation (e.g. "e2e4", "Nf3")
    fen: z.string().min(10).max(100), // FEN string
  }),
});

export const ChessResignSchema = z.object({
  type: z.literal('chess:resign'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

export const ChessDrawOfferSchema = z.object({
  type: z.literal('chess:draw_offer'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

export const ChessDrawAcceptSchema = z.object({
  type: z.literal('chess:draw_accept'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

// --- Pong messages ---

/**
 * `paddleY` is the TARGET absolute Y in game units (NOT a delta). Server
 * clamps to legal paddle bounds during interpolation; sending an out-of-field
 * value is not rejected here so the server can log + clamp (anti-cheat
 * surface, design §7).
 *
 * `sequenceNumber` is monotonic uint32. Duplicates and backward sequences
 * drop at the worker; forward gaps ≤ 5 accept silently, > 5 accept but log.
 */
export const PongPaddleInputSchema = z.object({
  type: z.literal('pong:paddle_input'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
    sequenceNumber: z.number().int().nonnegative().max(0xffffffff),
    /**
     * Generous numeric bound caps the anti-amplification cost — without it,
     * an attacker could send paddleY=1e300 at line rate and force the worker
     * to allocate + format millions of log entries per second.
     * 10 000 is ~12.5x the field height (500); the worker still clamps the
     * value to legal bounds during interpolation, but rejects values that
     * could ONLY be a malformed/malicious client.
     */
    paddleY: z.number().finite().min(-10_000).max(10_000),
  }),
});

export const PongResignSchema = z.object({
  type: z.literal('pong:resign'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
  }),
});

// ─── Settlement consensus (from shared/schemas/settle-messages) ─────────
// The payload schemas are the shared protocol contract; this gate adds the
// envelope (type + optional correlationId). settle:report is fund-critical
// (it triggers on-chain settlement or the void path); settle:reset only
// clears a stale proposal and moves no funds.

export const SettleReportSchema = z.object({
  type: z.literal('settle:report'),
  correlationId: optionalCorrelationId,
  payload: SettleReportPayloadSchema,
});

export const SettleResetSchema = z.object({
  type: z.literal('settle:reset'),
  correlationId: optionalCorrelationId,
  payload: SettleResetPayloadSchema,
});

// ─── Commit-Reveal (from shared/ws-messages) ────────────────────────

export const CommitRevealSubmitSchema = z.object({
  type: z.literal('commit:submit'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
    /** Transaction hash of the on-chain commitChoice call. */
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, 'invalid txHash'),
  }),
});

export const CommitRevealRevealSchema = z.object({
  type: z.literal('reveal:submit'),
  correlationId: optionalCorrelationId,
  payload: z.object({
    duelId: BigIntDecimal,
    /** Transaction hash of the on-chain revealChoice call. */
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, 'invalid txHash'),
  }),
});

/**
 * Discriminated union of all valid client messages.
 * Messages that don't match any variant are rejected.
 */
export const ClientMessageSchema = z.discriminatedUnion('type', [
  AuthMessageSchema,
  QueueJoinSchema,
  QueueLeaveSchema,
  QueueBotAcceptedSchema,
  DuelChooseSchema,
  AckSchema,
  PingSchema,
  ChessMoveSchema,
  ChessResignSchema,
  ChessDrawOfferSchema,
  ChessDrawAcceptSchema,
  PongPaddleInputSchema,
  PongResignSchema,
  SettleReportSchema,
  SettleResetSchema,
  CommitRevealSubmitSchema,
  CommitRevealRevealSchema,
]);

export type ValidatedClientMessage = z.infer<typeof ClientMessageSchema>;
export type ValidatedAuthMessage = z.infer<typeof AuthMessageSchema>;
export type ValidatedQueueJoin = z.infer<typeof QueueJoinSchema>;
export type ValidatedDuelChoose = z.infer<typeof DuelChooseSchema>;
