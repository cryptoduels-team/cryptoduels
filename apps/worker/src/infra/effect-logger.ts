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

type EffectLogMethod = (
  action: string,
  details?: Record<string, unknown>,
) => Effect.Effect<void>;

export const effectLogInfo: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.info(action, details));

export const effectLogWarn: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.warn(action, details));

export const effectLogError: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.error(action, details));

export const effectLogDebug: EffectLogMethod = (action, details) =>
  Effect.sync(() => logger.debug(action, details));

export const effectLogger = {
  info: effectLogInfo,
  warn: effectLogWarn,
  error: effectLogError,
  debug: effectLogDebug,
} as const;
