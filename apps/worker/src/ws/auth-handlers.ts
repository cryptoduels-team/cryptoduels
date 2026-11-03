/**
 * Auth message handlers for unauthenticated WebSocket connections.
 *
 * Extracted from handlers.ts to keep the main handler under 400 lines.
 */

import crypto from 'node:crypto';
import { normalizeAddress } from '@cryptoduels/shared/validation/normalize-address';
import type { z } from 'zod';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import { AuthMessageSchema } from './schemas.js';
import { sendError, sendMessage } from './send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from './types.js';

/**
 * Session lifetime before re-validation is required (30 minutes).
 * On-demand check before fund-critical actions — not a periodic timer.
 */
export const AUTH_SESSION_LIFETIME_MS = 30 * 60 * 1000;

/**
 * Handle auth message from unauthenticated connection.
 * On success: register session, clear auth timeout, send auth_success.
 * On failure: close with 4001.
 */
export async function handleAuthMessage(
  ws: AuthenticatedWebSocket,
  data: Buffer,
  deps: HandlerDeps,
): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const result = AuthMessageSchema.safeParse(parsed);
  if (!result.success) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const msg = result.data;

  if (msg.type === 'auth:siwe') {
    await handleSiweAuth(ws, msg, deps);
    return;
  }

  // --- auth:resume ---
  await handleResumeAuth(ws, msg, deps);
}

/**
 * Perform SIWE authentication. The !ws.expectedNonce guard applies here.
 */
async function handleSiweAuth(
  ws: AuthenticatedWebSocket,
  msg: z.infer<typeof AuthMessageSchema> & { type: 'auth:siwe' },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.expectedNonce) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const authResult = await deps.siweVerifier.verify(
    msg.payload.message,
    msg.payload.signature,
    ws.expectedNonce,
  );

  if (!authResult.success || !authResult.address) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  await completeAuth(ws, authResult.address, deps);
}

/**
 * Perform resume-token authentication. No nonce check — token IS the proof.
 * On success: consume the old token, establish session, issue a fresh token.
 */
async function handleResumeAuth(
  ws: AuthenticatedWebSocket,
  msg: z.infer<typeof AuthMessageSchema> & { type: 'auth:resume' },
  deps: HandlerDeps,
): Promise<void> {
  if (!deps.resumeTokenStore) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const addr = await deps.resumeTokenStore.consume(msg.payload.token);
  if (!addr) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  ws.lastSeq = msg.lastSeq;
  await completeAuth(ws, addr, deps);
}

/**
 * Common path after successful auth (SIWE or resume).
 * Issues a fresh resume token when Redis is available.
 */
async function completeAuth(
  ws: AuthenticatedWebSocket,
  address: `0x${string}`,
  deps: HandlerDeps,
): Promise<void> {
  // SECURITY/UX: normalize BEFORE mutating the session. The address reaching
  // this point is the one CLAIMED in the SIWE message (auth/siwe.ts verifies the
  // signature against that claim), i.e. it is client-controlled, and
  // `normalizeAddress` rejects a spelling whose mixed-case EIP-55 checksum does
  // not match. Previously the session was marked authenticated first, so that
  // rejection left `authenticated = true` with no address and died in the
  // generic 4001 catch in ws/server.ts, telling the player nothing. Now the
  // failure is explicit, actionable and leaves no half-applied session behind.
  let normalized: `0x${string}`;
  try {
    normalized = normalizeAddress(address);
  } catch (err) {
    logger.warn('auth:address_rejected', {
      reason: err instanceof Error ? err.message : String(err),
    });
    sendError(ws, 'INVALID_ADDRESS');
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Address failed validation');
    return;
  }
  ws.authenticated = true;
  ws.address = normalized;
  ws.lastAuthValidation = Date.now();
  if (ws.authTimeout) {
    clearTimeout(ws.authTimeout);
    ws.authTimeout = undefined;
  }
  // Release the pre-auth IP-cap slot so users behind the same NAT can still
  // reach the upgrade handler. The pre-auth cap exists to absorb connection
  // flooding by anonymous peers — a verified wallet has already paid that
  // entry cost, so it doesn't need to hold the slot for the rest of its session.
  ws.releaseIpCapSlot?.();

  // Notify server that auth succeeded (e.g. to arm reauth timer)
  deps.onAuthenticated?.(ws);

  deps.sessions.register(normalized, ws);
  // @security Funds path: cancel any pending Pong forfeit timer armed by the
  // close handler when the player dropped. Without this, a player who
  // reconnects within the 5s grace window still auto-forfeits and loses
  // their escrow to the opponent. handleReconnect is a no-op when there is
  // no active Pong game for this address.
  deps.pongManager?.handleReconnect(normalized, ws);

  // Issue a fresh resume token (rotation: old was consumed via GETDEL).
  let resumeToken: string | undefined;
  if (deps.resumeTokenStore && deps.redis) {
    const token = await deps.resumeTokenStore.issue(normalized);
    if (token) resumeToken = token;
  }

  const correlationId = crypto.randomUUID();
  sendMessage(ws, {
    type: 'auth:success',
    correlationId,
    payload: { address: normalized, resumeToken },
  });
}

/** Re-export sendMessage for consumers that need it. */
export { sendError, sendMessage };
