/**
 * Zod schemas for WebSocket message validation.
 *
 * Every inbound WS message MUST pass Zod safeParse before processing.
 * Server NEVER trusts client-sent values for amounts or outcomes.
 */

import { z } from 'zod';

/**
 * Message version field — forward-compatible schema evolution.
 * Default: 1. Clients MAY send `v: 2` in the future for new message formats.
 * Server uses version to select the correct schema/handler.
 */
const versionField = z.number().int().min(1).default(1).optional();

// --- Inbound (Client → Server) ---

export const AuthMessageSchema = z.object({
  v: versionField,
  type: z.literal('auth:siwe'),
  payload: z.object({
    message: z.string().min(1).max(2048),
    signature: z.string().min(1).max(256),
  }),
});

export const QueueJoinSchema = z.object({
  type: z.literal('queue:join'),
  payload: z.object({
    tier: z.number().int().min(1).max(6),
    gameType: z.number().int().min(0).max(4).optional(),
  }),
});

export const QueueLeaveSchema = z.object({
  type: z.literal('queue:leave'),
});

export const DuelChooseSchema = z.object({
  type: z.literal('duel:choose'),
  requestId: z.string().min(1).max(64),
  payload: z.object({
    duelId: z.string().min(1).max(78), // uint256 as decimal string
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
});

/**
 * Discriminated union of all valid client messages.
 * Messages that don't match any variant are rejected.
 */
export const ClientMessageSchema = z.discriminatedUnion('type', [
  AuthMessageSchema,
  QueueJoinSchema,
  QueueLeaveSchema,
  DuelChooseSchema,
  AckSchema,
  PingSchema,
]);

export type ValidatedClientMessage = z.infer<typeof ClientMessageSchema>;
export type ValidatedAuthMessage = z.infer<typeof AuthMessageSchema>;
export type ValidatedQueueJoin = z.infer<typeof QueueJoinSchema>;
export type ValidatedDuelChoose = z.infer<typeof DuelChooseSchema>;
