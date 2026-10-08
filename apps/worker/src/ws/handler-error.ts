/**
 * Failure logging for the WebSocket message path.
 *
 * Extracted from `handlers.ts` (which is at its 400-line cap) and, more to the
 * point, because this is its own concern: the failure line MUST be emitted
 * INSIDE the request scope. The last-resort catch in `ws/server.ts` runs outside
 * it, so a line logged there carries the address but loses the `correlationId`
 * the client sent and the `command` that was executing — the two keys an
 * incident is searched by, across thousands of concurrent connections.
 */
import { getContext } from '../infra/async-context.js';
import { logger } from '../logger.js';

/** Marks an error whose failure line was already emitted with its request context. */
export const HANDLER_ERROR_LOGGED = Symbol('handlerErrorLogged');

/**
 * Emit the failure line with the current request context, mark the error so the
 * caller's own catch does not log it again without that context, and rethrow.
 */
export function logHandlerFailureAndRethrow(err: unknown): never {
  logger.error('ws:handler_error', {
    error: err instanceof Error ? err.message : String(err),
    ...getContext(),
  });
  if (err !== null && typeof err === 'object') {
    Object.assign(err, { [HANDLER_ERROR_LOGGED]: true });
  }
  throw err;
}
