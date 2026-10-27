/**
 * Tests for the in-process wide-event seam (`observeWideEvents`).
 *
 * The seam exists so a log line can be asserted as a contract without mocking
 * the logger: 42 worker test files were held in slice A precisely because their
 * logger assertion *is* what the test proves. Two properties matter more than the
 * happy path and are pinned here:
 *
 *   1. An observer must never be able to break a caller — this runs on WS
 *      handlers and saga steps that move funds.
 *   2. Observers see the post-redaction payload, i.e. the same bytes production
 *      ships. Asserting pre-redaction fields would create a test that passes while
 *      the line actually emitted hides or leaks the value.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { logger, observeWideEvents, type WideEventRecord } from './logger.js';

let detach: (() => void) | undefined;

afterEach(() => {
  detach?.();
  detach = undefined;
});

function capture(): WideEventRecord[] {
  const events: WideEventRecord[] = [];
  detach = observeWideEvents((event) => events.push(event));
  return events;
}

describe('observeWideEvents', () => {
  it('delivers level, action, fields and ambient context', () => {
    const events = capture();
    logger.warn('test:seam:event', { duelId: '42', reason: 'unit' });

    expect(events).toHaveLength(1);
    expect(events[0].level).toBe('warn');
    expect(events[0].action).toBe('test:seam:event');
    expect(events[0].fields).toMatchObject({ duelId: '42', reason: 'unit' });
    expect(events[0].context).toEqual(expect.any(Object));
  });

  it('delivers the redacted payload, not the raw one', () => {
    const events = capture();
    logger.info('test:seam:redaction', { playerId: '0xabc', signature: '0xdeadbeef' });

    expect(events[0].fields).toMatchObject({ playerId: '0xabc' });
    expect(events[0].fields?.signature).toBe('[REDACTED]');
  });

  it('stops delivering after the returned detach function runs', () => {
    const events = capture();
    logger.info('test:seam:before');
    detach?.();
    logger.info('test:seam:after');

    expect(events.map((event) => event.action)).toEqual(['test:seam:before']);
  });

  it('swallows a throwing observer instead of failing the caller', () => {
    detach = observeWideEvents(() => {
      throw new Error('observer exploded');
    });

    expect(() => logger.error('test:seam:throwing', { duelId: '7' })).not.toThrow();
  });

  it('keeps every observer isolated from the others', () => {
    const first: WideEventRecord[] = [];
    const second: WideEventRecord[] = [];
    const stopFirst = observeWideEvents((event) => first.push(event));
    detach = observeWideEvents((event) => second.push(event));

    logger.info('test:seam:fanout');
    stopFirst();
    logger.info('test:seam:after-stop');

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
  });
});
