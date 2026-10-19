/**
 * Custom WebSocket close codes (RFC 6455, range 4000-4999).
 *
 * Standard codes:
 * - 1000: Normal closure
 * - 1001: Going Away (server restart)
 * - 1012: Service Restart (reconnect immediately)
 * - 1013: Try Again Later (reconnect with backoff)
 *
 * Reserved (NEVER send manually): 1005, 1006, 1015
 */

export const CLOSE_CODES = {
  /** SIWE verification failed or auth timeout */
  AUTH_FAILED: 4001,
  /** Another connection opened with same address */
  SESSION_REPLACED: 4002,
  /** Exceeded message rate limit persistently */
  RATE_LIMITED: 4003,
  /** Heartbeat timeout — missed pong threshold exceeded */
  HEARTBEAT_TIMEOUT: 4004,
  /** Persistent malformed messages */
  POLICY_VIOLATION: 4008,
  /** Graceful shutdown in progress */
  SERVER_SHUTDOWN: 4009,
  /** Session expired — re-auth required (SIWE token older than 30 min) */
  AUTH_EXPIRED: 4010,
} as const;

export type CloseCode = (typeof CLOSE_CODES)[keyof typeof CLOSE_CODES];
