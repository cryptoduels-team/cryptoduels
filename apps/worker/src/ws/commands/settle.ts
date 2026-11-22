/**
 * Commands: settle:report + settle:reset — skill-duel settlement consensus
 * (odd/tasks/permissionless-settlement.md, T2).
 *
 * The command layer is thin: parse the duelId to bigint and delegate to
 * `SettlementController`, which owns the guard, the consensus CAS, the
 * `settle:consensus` broadcast, the void path and the T3 submission trigger.
 *
 * Response convention (house pattern, pong:resign): on success there is NO
 * correlated ack — the `settle:consensus` broadcast to both players IS the
 * user-visible response. On failure the correlated error envelope is sent.
 *
 * @security Funds path. `settle:report` is in FUND_CRITICAL_TYPES
 * (handlers.ts) so a fresh SIWE validation is required before it runs.
 */

import type { SettleOutcome } from '@cryptoduels/shared/schemas/settle-messages';
import { logger } from '../../logger.js';
import { sendError } from '../send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from '../types.js';

/** Parse the decimal-string duelId; schema already validated the shape. */
function toBigInt(duelId: string): bigint | undefined {
  try {
    return BigInt(duelId);
  } catch {
    return undefined;
  }
}

export async function handleSettleReport(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string; outcome: SettleOutcome; replayHash?: string },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  if (!deps.settlement) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  const duelId = toBigInt(payload.duelId);
  if (duelId === undefined) {
    sendError(ws, 'INVALID_MESSAGE');
    return;
  }

  try {
    const result = await deps.settlement.report(
      duelId,
      ws.address,
      payload.outcome,
      payload.replayHash ?? null,
    );
    if (result.kind === 'error') {
      sendError(ws, result.code);
    }
    // Success: no correlated response — the settle:consensus broadcast is the
    // user-visible state (both players receive it, including the counterparty).
  } catch (err) {
    logger.error('settle:report_failed', {
      action: 'settle:report_failed',
      duelId: payload.duelId,
      address: ws.address,
      error: err instanceof Error ? err.message : String(err),
    });
    sendError(ws, 'INTERNAL_ERROR');
  }
}

export async function handleSettleReset(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  if (!deps.settlement) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  const duelId = toBigInt(payload.duelId);
  if (duelId === undefined) {
    sendError(ws, 'INVALID_MESSAGE');
    return;
  }

  try {
    const result = await deps.settlement.reset(duelId, ws.address);
    if (result.kind === 'error') {
      sendError(ws, result.code);
    }
    // Success: the `settle:consensus` {state:'reset'} broadcast is the response.
  } catch (err) {
    logger.error('settle:reset_failed', {
      action: 'settle:reset_failed',
      duelId: payload.duelId,
      address: ws.address,
      error: err instanceof Error ? err.message : String(err),
    });
    sendError(ws, 'INTERNAL_ERROR');
  }
}
