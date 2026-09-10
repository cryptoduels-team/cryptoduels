/**
 * effect-logger.test.ts — TDD RED phase for Effect-based logger adapter (F5).
 *
 * 8 tests covering:
 *   1. Return type is Effect (not Promise/void)
 *   2-5. Delegation to logger.info/warn/error/debug on Effect.run
 *   6. Convenience object exposes {info, warn, error, debug}
 *   7. Lazy: constructing Effect does NOT call logger
 *   8. Composition with Effect.tapError (real pattern from effect-retry.ts:84-91)
 *
 * Stub returns Effect.void without calling logger → tests 2-5 FAIL (RED).
 */
import { Cause, Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import {
  effectLogDebug,
  effectLogError,
  effectLogger,
  effectLogInfo,
  effectLogWarn,
} from './effect-logger.js';

function runSync<A>(effect: Effect.Effect<A>): A {
  return Effect.runSync(effect as never);
}

describe('effect-logger', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'info');
    vi.spyOn(logger, 'warn');
    vi.spyOn(logger, 'error');
    vi.spyOn(logger, 'debug');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('effectLogInfo', () => {
    it('returns an Effect (not Promise or void)', () => {
      const effect = effectLogInfo('test:action');
      expect(effect).toBeDefined();
      expect(typeof effect).not.toBe('function');
    });

    it('delegates to logger.info when Effect is run', () => {
      const effect = effectLogInfo('test:action', { key: 'value' });
      runSync(effect);
      expect(logger.info).toHaveBeenCalledOnce();
      expect(logger.info).toHaveBeenCalledWith('test:action', { key: 'value' });
    });
  });

  describe('effectLogWarn', () => {
    it('returns an Effect', () => {
      const effect = effectLogWarn('test:action');
      expect(effect).toBeDefined();
    });

    it('delegates to logger.warn when Effect is run', () => {
      const effect = effectLogWarn('test:warn', { severity: 'medium' });
      runSync(effect);
      expect(logger.warn).toHaveBeenCalledOnce();
      expect(logger.warn).toHaveBeenCalledWith('test:warn', { severity: 'medium' });
    });
  });

  describe('effectLogError', () => {
    it('returns an Effect', () => {
      const effect = effectLogError('test:action');
      expect(effect).toBeDefined();
    });

    it('delegates to logger.error when Effect is run', () => {
      const effect = effectLogError('test:error', { code: 500 });
      runSync(effect);
      expect(logger.error).toHaveBeenCalledOnce();
      expect(logger.error).toHaveBeenCalledWith('test:error', { code: 500 });
    });
  });

  describe('effectLogDebug', () => {
    it('returns an Effect', () => {
      const effect = effectLogDebug('test:action');
      expect(effect).toBeDefined();
    });

    it('delegates to logger.debug when Effect is run', () => {
      const effect = effectLogDebug('test:debug', { trace: true });
      runSync(effect);
      expect(logger.debug).toHaveBeenCalledOnce();
      expect(logger.debug).toHaveBeenCalledWith('test:debug', { trace: true });
    });
  });

  describe('effectLogger convenience object', () => {
    it('exposes {info, warn, error, debug} functions', () => {
      expect(effectLogger).toBeDefined();
      expect(typeof effectLogger.info).toBe('function');
      expect(typeof effectLogger.warn).toBe('function');
      expect(typeof effectLogger.error).toBe('function');
      expect(typeof effectLogger.debug).toBe('function');
    });

    it('convenience info delegates to logger.info', () => {
      runSync(effectLogger.info('convenience:test'));
      expect(logger.info).toHaveBeenCalledOnce();
      expect(logger.info).toHaveBeenCalledWith('convenience:test', undefined);
    });
  });

  describe('laziness', () => {
    it('constructing the Effect does NOT call logger — only running does', () => {
      const effect = effectLogInfo('lazy:test');
      expect(logger.info).not.toHaveBeenCalled();
      runSync(effect);
      expect(logger.info).toHaveBeenCalledOnce();
    });
  });

  describe('composition', () => {
    it('effectLogWarn works inside Effect.tapError (effect-retry pattern)', () => {
      const failingEffect = Effect.fail(new Error('rpc timeout'));
      const composed = failingEffect.pipe(
        Effect.tapError((err) =>
          effectLogWarn('retry:attempt_failed', {
            error: err instanceof Error ? err.message : String(err),
          }),
        ),
      );

      const exit = Effect.runSyncExit(composed);
      expect(exit._tag).toBe('Failure');
      // tapError must observe the error without consuming it: the original
      // failure stays on the channel for downstream retry/catch handlers.
      if (exit._tag === 'Failure') {
        const failure = Cause.squash(exit.cause);
        expect((failure as Error).message).toBe('rpc timeout');
      }
      expect(logger.warn).toHaveBeenCalledOnce();
      expect(logger.warn).toHaveBeenCalledWith('retry:attempt_failed', {
        error: 'rpc timeout',
      });
    });
  });
});
