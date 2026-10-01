import { logger } from '../logger.js';
import type { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

/** Re-validate an authenticated socket's session every 30 minutes. */
export const REAUTH_INTERVAL_MS = 30 * 60 * 1000;

export interface ReauthHandlerInput {
  sessions: SessionManager;
  intervalMs?: number;
}

/**
 * Builds the `onAuthenticated` hook that re-validates a socket's session on an
 * interval: the session must still exist and be younger than two intervals,
 * otherwise the socket is closed with 4001.
 */
export function createReauthHandler(
  input: ReauthHandlerInput,
): (ws: AuthenticatedWebSocket) => void {
  const intervalMs = input.intervalMs ?? REAUTH_INTERVAL_MS;

  return (ws: AuthenticatedWebSocket): void => {
    const reauthTimer = setInterval(async () => {
      if (!ws.authenticated) return;
      try {
        const session = ws.address ? input.sessions.get(ws.address) : undefined;
        if (!session) {
          ws.close(4001, 'Session expired');
          return;
        }
        // Check staleness using the PREVIOUS validation timestamp, THEN refresh.
        // The old code set `lastAuthValidation = Date.now()` before checking,
        // which always made the staleness check compare against itself (always 0 delta).
        const stale =
          ws.lastAuthValidation > 0 && Date.now() - ws.lastAuthValidation > intervalMs * 2;
        if (stale) {
          ws.close(4001, 'Session expired');
          return;
        }
        ws.lastAuthValidation = Date.now();
      } catch (err) {
        logger.error('ws:reauth_error', {
          playerId: ws.address,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, intervalMs);
    ws.reauthTimer = reauthTimer;
  };
}
