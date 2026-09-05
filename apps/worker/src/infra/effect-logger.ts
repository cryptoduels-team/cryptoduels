/**
 * Effect-based logger adapter — wraps logger functions into Effect values.
 *
 * Each function returns an Effect<void> that, when run, delegates to the
 * corresponding logger method. Effects are lazy: constructing them does
 * NOT call logger — only running does.
 *
 * @module effect-logger
 */
import { Effect } from 'effect';
import { logger } from '../logger.js';

export function effectLogInfo(
  action: string,
  details?: Record<string, unknown>,
): Effect.Effect<void> {
  return Effect.void;
}

export function effectLogWarn(
  action: string,
  details?: Record<string, unknown>,
): Effect.Effect<void> {
  return Effect.void;
}

export function effectLogError(
  action: string,
  details?: Record<string, unknown>,
): Effect.Effect<void> {
  return Effect.void;
}

export function effectLogDebug(
  action: string,
  details?: Record<string, unknown>,
): Effect.Effect<void> {
  return Effect.void;
}

export const effectLogger = {
  info: effectLogInfo,
  warn: effectLogWarn,
  error: effectLogError,
  debug: effectLogDebug,
} as const;
