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

/** The error codes `sendError` accepts (its own ErrorCode parameter type). */
type SendableError = Parameters<typeof sendError>[1];

/** Parse the decimal-string duelId; schema already validated the shape. */
function toBigInt(duelId: string): bigint | undefined {
  try {
    return BigInt(duelId);
  } catch {
    return undefined;
  }
}

/** Shape shared by both handlers: parse + delegate + correlated error. */
type SettleCall = (
  settlement: NonNullable<HandlerDeps['settlement']>,
  address: `0x${string}`,
  duelId: bigint,
) => Promise<'ok' | { error: SendableError }>;

/** Shared thin body: guard deps, parse duelId, delegate, map errors. */
async function runSettleCommand(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
  deps: HandlerDeps,
  call: SettleCall,
  failureLog: 'settle:report_failed' | 'settle:reset_failed',
): Promise<void> {
  if (!ws.address) return;
  const settlement = deps.settlement;
  if (!settlement) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  const duelId = toBigInt(payload.duelId);
  if (duelId === undefined) {
    sendError(ws, 'INVALID_MESSAGE');
    return;
  }

  try {
    const result = await call(settlement, ws.address, duelId);
    if (result !== 'ok') {
      sendError(ws, result.error);
    }
    // Success: no correlated response — the settle:consensus broadcast is the
    // user-visible state (both players receive it, including the counterparty).
  } catch (err) {
    logger.error(failureLog, {
      action: failureLog,
      duelId: payload.duelId,
      address: ws.address,
      error: err instanceof Error ? err.message : String(err),
    });
    sendError(ws, 'INTERNAL_ERROR');
  }
}

export async function handleSettleReport(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string; outcome: SettleOutcome; replayHash?: string },
  deps: HandlerDeps,
): Promise<void> {
  await runSettleCommand(
    ws,
    payload,
    deps,
    async (settleSvc, address, duelId) => {
      const result = await settleSvc.report(
        duelId,
        address,
        payload.outcome,
        payload.replayHash ?? null,
      );
      return result.kind === 'error' ? { error: result.code } : 'ok';
    },
    'settle:report_failed',
  );
}

export async function handleSettleReset(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
  deps: HandlerDeps,
): Promise<void> {
  await runSettleCommand(
    ws,
    payload,
    deps,
    async (settleSvc, address, duelId) => {
      const result = await settleSvc.reset(duelId, address);
      return result.kind === 'error' ? { error: result.code } : 'ok';
    },
    'settle:reset_failed',
  );
}
