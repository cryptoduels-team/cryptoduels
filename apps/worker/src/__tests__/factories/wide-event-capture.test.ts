/**
 * Tests for the `captureWideEvents` factory — the tool that replaces the logger
 * mock in 42 held worker tests.
 *
 * The factory is small, so the value here is in the failure modes: a stray
 * observer leaking between tests, a level filter that silently matches the wrong
 * records, and the "assert silence" case, which is the one a mock always got
 * wrong (a mock that was never called proves nothing about what the worker did).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { logger } from '../../logger.js';
import { captureWideEvents } from './wide-event-capture.js';

let capture: ReturnType<typeof captureWideEvents>;

beforeEach(() => {
  capture = captureWideEvents();
});

afterEach(() => {
  capture.stop();
});

describe('captureWideEvents', () => {
  it('records level, action and fields of a real emission', () => {
    logger.warn('test:capture:one', { duelId: '7' });

    expect(capture.at('warn', 'test:capture:one')).toHaveLength(1);
    expect(capture.fields('warn', 'test:capture:one')).toEqual([
      expect.objectContaining({ duelId: '7' }),
    ]);
    expect(capture.has('warn', 'test:capture:one')).toBe(true);
  });

  it('filters by level, so a differently-levelled line cannot satisfy the assertion', () => {
    logger.info('test:capture:level', { duelId: '7' });

    expect(capture.at('warn')).toHaveLength(0);
    expect(capture.fields('info', 'test:capture:level')).toHaveLength(1);
  });

  it('reports silence for a level+action that was never emitted', () => {
    logger.info('test:capture:present');

    expect(capture.at('warn', 'test:capture:absent')).toHaveLength(0);
  });

  it('keeps emission order, which is what multi-line contracts assert', () => {
    logger.info('test:capture:first');
    logger.error('test:capture:second');

    expect(capture.events.map((event) => event.action)).toEqual([
      'test:capture:first',
      'test:capture:second',
    ]);
  });

  it('reset clears the buffer without detaching the observer', () => {
    logger.info('test:capture:before-reset');
    capture.reset();
    logger.info('test:capture:after-reset');

    expect(capture.events.map((event) => event.action)).toEqual(['test:capture:after-reset']);
  });

  it('stop detaches, so a second capture does not see the first buffer', () => {
    capture.stop();
    const second = captureWideEvents();
    try {
      logger.info('test:capture:second-observer');
      expect(capture.events).toHaveLength(0);
      expect(second.events).toHaveLength(1);
    } finally {
      second.stop();
    }
  });
});
