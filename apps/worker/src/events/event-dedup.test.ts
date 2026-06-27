import { describe, it, expect, beforeEach } from 'vitest';
import { EventDedup } from './event-dedup.js';

describe('EventDedup', () => {
  let dedup: EventDedup;

  beforeEach(() => {
    dedup = new EventDedup(100);
  });

  it('accepts first event and rejects duplicate', () => {
    const key = '0xabc:0';
    expect(dedup.check(key)).toBe(true);
    expect(dedup.check(key)).toBe(false);
  });

  it('accepts different events', () => {
    expect(dedup.check('0xabc:0')).toBe(true);
    expect(dedup.check('0xabc:1')).toBe(true);
    expect(dedup.check('0xdef:0')).toBe(true);
  });

  it('evicts old entries after max size', () => {
    for (let i = 0; i < 100; i++) {
      dedup.check(`tx${i}:0`);
    }
    expect(dedup.size).toBe(100);

    // Adding one more evicts the oldest
    dedup.check('tx100:0');
    expect(dedup.size).toBe(100);
    expect(dedup.check('tx0:0')).toBe(true); // evicted, can re-enter
  });
});
