/**
 * WebSocket error code registry.
 *
 * Standardized numeric error codes for WS `error` messages.
 * Allocated per domain:
 *   4000–4009  — protocol / transport errors
 *   4010–4019  — message / request errors
 *   4020–4029  — matchmaking / queue errors
 *   4030–4039  — auth / session errors
 *   4040–4049  — game / duel errors
 *   4500       — internal server error
 *
 * Pattern: always use these codes in WS error envelopes.
 * Never ad-hoc string error codes on the wire — use these instead.
 */

export const WsErrorCode = {
  /** 4000 — Generic protocol error (malformed frame, etc.) */
  PROTOCOL_ERROR: 4000,
  /** 4001 — Unauthorized (invalid/expired SIWE token) */
  UNAUTHORIZED: 4001,
  /** 4002 — Invalid message (schema validation failure) */
  INVALID_MESSAGE: 4002,
  /** 4003 — Rate limited (too many messages from this client) */
  RATE_LIMITED: 4003,
  /** 4008 — Heartbeat timeout (no ping received within 60s) */
  HEARTBEAT_TIMEOUT: 4008,
  /** 4010 — Connection throttled (per-IP connection limit exceeded) */
  CONNECTION_THROTTLED: 4010,
  /** 4020 — Already in queue */
  ALREADY_IN_QUEUE: 4020,
  /** 4021 — Already in duel */
  ALREADY_IN_DUEL: 4021,
  /** 4022 — Not in queue */
  NOT_IN_QUEUE: 4022,
  /** 4023 — Queue full (tier capacity reached) */
  QUEUE_FULL: 4023,
  /** 4024 — Insufficient balance for the requested tier */
  INSUFFICIENT_BALANCE: 4024,
  /** 4025 — Cooldown active (anti-spam: player must wait before rejoining) */
  COOLDOWN_ACTIVE: 4025,
  /** 4026 — Pairing in progress (live proposal exists; do not clear) */
  PAIRING_IN_PROGRESS: 4026,
  /** 4030 — Auth expired (session lifetime exceeded) */
  AUTH_EXPIRED: 4030,
  /** 4031 — Auth failed (SIWE signature invalid) */
  AUTH_FAILED: 4031,
  /** 4040 — Duel not found (generic — covers resolved races in any game) */
  DUEL_NOT_FOUND: 4040,
  /** 4043 — Chess game not found (benign race: server ended game before client's last move) */
  CHESS_GAME_NOT_FOUND: 4043,
  /** 4044 — Pong game not found (benign race: server ended game before client's last input) */
  PONG_GAME_NOT_FOUND: 4044,
  /** 4041 — Invalid choice */
  CHOICE_INVALID: 4041,
  /** 4042 — Choice timeout */
  CHOICE_TIMEOUT: 4042,
  /** 4045 — Settlement consensus: a second report from the proposing player is rejected (first-tap-locks) */
  SETTLE_PROPOSAL_LOCKED: 4045,
  /** 4046 — Settlement consensus already terminal (agreed or voided) — further reports/resets are ignored */
  SETTLE_CONSENSUS_FINAL: 4046,
  /** 4047 — settle:report on a non-skill duel (VRF instant games are auto-settled on-chain) */
  SETTLE_NOT_SKILL_DUEL: 4047,
  /** 4048 — queue:bot_accepted without a live offer (constitution #8: single-use consent) */
  BOT_NO_PENDING_OFFER: 4048,
  /** 4500 — Internal server error (unexpected failure) */
  INTERNAL_ERROR: 4500,
} as const;

/** All WsErrorCode values — used for validation at the WS boundary. */
export type WsErrorCodeValue = (typeof WsErrorCode)[keyof typeof WsErrorCode];

/** Map from WsErrorCode value to human-readable name. */
export const WsErrorName: Record<WsErrorCodeValue, string> = {
  [WsErrorCode.PROTOCOL_ERROR]: 'PROTOCOL_ERROR',
  [WsErrorCode.UNAUTHORIZED]: 'UNAUTHORIZED',
  [WsErrorCode.INVALID_MESSAGE]: 'INVALID_MESSAGE',
  [WsErrorCode.RATE_LIMITED]: 'RATE_LIMITED',
  [WsErrorCode.HEARTBEAT_TIMEOUT]: 'HEARTBEAT_TIMEOUT',
  [WsErrorCode.CONNECTION_THROTTLED]: 'CONNECTION_THROTTLED',
  [WsErrorCode.ALREADY_IN_QUEUE]: 'ALREADY_IN_QUEUE',
  [WsErrorCode.ALREADY_IN_DUEL]: 'ALREADY_IN_DUEL',
  [WsErrorCode.NOT_IN_QUEUE]: 'NOT_IN_QUEUE',
  [WsErrorCode.QUEUE_FULL]: 'QUEUE_FULL',
  [WsErrorCode.INSUFFICIENT_BALANCE]: 'INSUFFICIENT_BALANCE',
  [WsErrorCode.COOLDOWN_ACTIVE]: 'COOLDOWN_ACTIVE',
  [WsErrorCode.PAIRING_IN_PROGRESS]: 'PAIRING_IN_PROGRESS',
  [WsErrorCode.AUTH_EXPIRED]: 'AUTH_EXPIRED',
  [WsErrorCode.AUTH_FAILED]: 'AUTH_FAILED',
  [WsErrorCode.DUEL_NOT_FOUND]: 'DUEL_NOT_FOUND',
  [WsErrorCode.CHESS_GAME_NOT_FOUND]: 'CHESS_GAME_NOT_FOUND',
  [WsErrorCode.PONG_GAME_NOT_FOUND]: 'PONG_GAME_NOT_FOUND',
  [WsErrorCode.SETTLE_PROPOSAL_LOCKED]: 'SETTLE_PROPOSAL_LOCKED',
  [WsErrorCode.SETTLE_CONSENSUS_FINAL]: 'SETTLE_CONSENSUS_FINAL',
  [WsErrorCode.SETTLE_NOT_SKILL_DUEL]: 'SETTLE_NOT_SKILL_DUEL',
  [WsErrorCode.BOT_NO_PENDING_OFFER]: 'BOT_NO_PENDING_OFFER',
  [WsErrorCode.CHOICE_INVALID]: 'CHOICE_INVALID',
  [WsErrorCode.CHOICE_TIMEOUT]: 'CHOICE_TIMEOUT',
  [WsErrorCode.INTERNAL_ERROR]: 'INTERNAL_ERROR',
} as const;
