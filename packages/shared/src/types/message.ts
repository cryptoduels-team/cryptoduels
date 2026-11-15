/**
 * Message type definitions — split into client/server sub-modules for
 * tree-shaking and file-size management.
 *
 * All existing imports via `from '@cryptoduels/shared/src/types/message'`
 * continue to work unchanged.
 */

// ──────────────────────────────────────────────────────────────────────────────
// ErrorCode — shared by both client and server message shapes
// ──────────────────────────────────────────────────────────────────────────────

/** Error codes for the `error` server message. Defined here for type-safe client switching. */
export type ErrorCode =
  | 'AUTH_FAILED'
  | 'AUTH_EXPIRED'
  | 'QUEUE_FULL'
  | 'ALREADY_IN_QUEUE'
  | 'ALREADY_IN_DUEL'
  | 'INVALID_TIER'
  | 'INSUFFICIENT_BALANCE'
  | 'RATE_LIMITED'
  | 'CHOICE_TIMEOUT'
  | 'CHOICE_INVALID'
  | 'ILLEGAL_MOVE'
  | 'NOT_YOUR_TURN'
  | 'CHESS_GAME_NOT_FOUND'
  | 'PONG_GAME_NOT_FOUND'
  | 'INVALID_JSON'
  | 'INVALID_MESSAGE'
  | 'UNKNOWN_MESSAGE_TYPE'
  | 'ALREADY_AUTHENTICATED'
  | 'INTERNAL_ERROR'
  | 'COOLDOWN_ACTIVE'
  | 'PAIRING_IN_PROGRESS'
  | 'DUPLICATE_REQUEST_ID'
  /** The address in the client's message is malformed or has a bad EIP-55 checksum. */
  | 'INVALID_ADDRESS';

// ──────────────────────────────────────────────────────────────────────────────
// Re-exports — all existing imports keep working
// ──────────────────────────────────────────────────────────────────────────────

export type { ClientMessage } from './message-client.js';
export type { ServerMessage } from './message-server.js';
