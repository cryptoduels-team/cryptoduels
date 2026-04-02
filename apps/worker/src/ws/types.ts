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
}
