import type { ServerMessage } from '@cryptoduels/shared/src/types/message';

/**
 * Application-level keepalive interval. Railway's edge TCP proxy severs idle
 * WebSocket connections (close code 1006, no close frame) after ~15-30s — its
 * documented guidance is to send keepalive traffic every 10-30s. The server's
 * 30s protocol ping is too slow and browsers cannot emit protocol ping frames
 * from JS, so the client sends an app-level `{ type: 'ping' }` (server replies
 * `pong`). 10s sits safely below the proxy timeout. Without this, the idle
 * matchmaking connection drops, forcing a reconnect + SIWE re-sign loop that
 * also churns the queue and starves bot pairing.
 */
export const WS_KEEPALIVE_INTERVAL_MS = 10_000;

export type WsConnectionState =
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface UseWebSocketOptions {
  /** WebSocket server URL (wss://...) */
  url: string;
  /** Max reconnect attempts before giving up. Default: 10 */
  maxAttempts?: number;
  /** Max queued messages during disconnect. Default: 50 */
  maxQueueSize?: number;
  /** TTL for queued messages in ms. Default: 30000 */
  messageTtlMs?: number;
  /** Called for every server message after auth succeeds */
  onMessage?: (msg: ServerMessage) => void;
}
