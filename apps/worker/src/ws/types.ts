/**
 * Extended WebSocket type with authentication and lifecycle metadata.
 */

import type { WebSocket } from 'ws';

export interface AuthenticatedWebSocket extends WebSocket {
  /** Player address (lowercase, set after SIWE auth) */
  address?: `0x${string}`;
  /** Whether SIWE auth has been completed */
  authenticated: boolean;
  /** Timestamp when connection was established */
  connectedAt: number;
  /** Set to true on connect and pong; set to false before each ping */
  isAlive: boolean;
  /** Timer that closes connection if auth not completed within timeout */
  authTimeout?: ReturnType<typeof setTimeout>;
  /** Number of rate-limit violations */
  rateLimitViolations: number;
  /** The nonce sent to this client for SIWE verification */
  expectedNonce?: string;
  /**
   * Release the connections-by-IP slot held by this socket. Attached by the
   * upgrade handler; invoked by `handleAuthMessage` the moment SIWE auth
   * succeeds so the pre-auth DoS budget is returned to the pool. Idempotent —
   * the handler clears the field after the first call, and the close handler
   * skips its own decrement when this field is undefined.
   */
  releaseIpCapSlot?: () => void;
  /** Timestamp of last SIWE re-validation — 0 = not yet validated (forces re-auth on first critical action) */
  lastAuthValidation: number;
  /** Timer that periodically re-validates the SIWE session every 30 min. Cleared on close. */
  reauthTimer?: ReturnType<typeof setInterval>;
  /** Last outbound sequence number sent by the client (from auth message lastSeq).
   * Used for message replay on reconnect. Currently stored only — delivery is
   * deferred to a future implementation that requires per-connection outbound buffering.
   */
  lastSeq?: number;
}
