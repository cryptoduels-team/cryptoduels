import { describe, expect, it } from 'vitest';
import { MAX_PROCESSED_EVENTS, ProcessedEvents } from './processed-events.js';

const TX = '0x0000000000000000000000000000000000000000000000000000000000000001';

describe('ProcessedEvents — the delivery window', () => {
  it('claims a delivery once and refuses the repeat', () => {
    const seen = new ProcessedEvents();

    expect(seen.claim(TX, 0, false)).toBe(true);
    expect(seen.claim(TX, 0, false)).toBe(false);
  });

  it('treats different log indexes of the same transaction as different events', () => {
    // One transaction emits several logs; they are separate events.
    const seen = new ProcessedEvents();

    expect(seen.claim(TX, 0, false)).toBe(true);
    expect(seen.claim(TX, 1, false)).toBe(true);
  });

  it('does NOT block a removal because the addition was already claimed', () => {
    // The bug this module exists to fix. A reorg re-delivers the same
    // txHash:logIndex with removed=true, and that delivery is what undoes the
    // first one. Keying on the hash alone dropped it as a duplicate, so the
    // handlers never ran backwards.
    const seen = new ProcessedEvents();
    seen.claim(TX, 3, false);

    expect(seen.claim(TX, 3, true)).toBe(true);
  });

  it('still refuses a repeated removal', () => {
    const seen = new ProcessedEvents();
    seen.claim(TX, 3, true);

    expect(seen.claim(TX, 3, true)).toBe(false);
  });

  it('releases a delivery so a failed event can be retried', () => {
    const seen = new ProcessedEvents();
    seen.claim(TX, 7, false);

    seen.release(TX, 7, false);

    expect(seen.has(TX, 7, false)).toBe(false);
    expect(seen.claim(TX, 7, false)).toBe(true);
  });

  it('releasing something never claimed is harmless', () => {
    const seen = new ProcessedEvents();

    expect(() => seen.release(TX, 1, false)).not.toThrow();
    expect(seen.size).toBe(0);
  });

  it('keeps the window bounded: crossing the cap halves it, not one at a time', () => {
    const seen = new ProcessedEvents(10);

    for (let i = 0; i < 11; i++) seen.claim(TX, i, false);

    // 11 claims cross the cap of 10, so the oldest half goes: 11 - (11 - 5) = 5.
    expect(seen.size).toBe(5);
    expect(seen.has(TX, 0, false)).toBe(false);
    expect(seen.has(TX, 10, false)).toBe(true);
  });

  it('stays at the cap while it is exactly full', () => {
    const seen = new ProcessedEvents(10);

    for (let i = 0; i < 10; i++) seen.claim(TX, i, false);

    expect(seen.size).toBe(10);
    expect(seen.has(TX, 0, false)).toBe(true);
  });

  it('an evicted delivery becomes claimable again, which is the retry contract', () => {
    const seen = new ProcessedEvents(4);
    seen.claim(TX, 0, false);
    for (let i = 1; i < 6; i++) seen.claim(TX, i, false);

    expect(seen.has(TX, 0, false)).toBe(false);
    expect(seen.claim(TX, 0, false)).toBe(true);
  });

  it('the default window matches the value the processor documents', () => {
    const seen = new ProcessedEvents();
    for (let i = 0; i <= MAX_PROCESSED_EVENTS; i++) seen.claim(TX, i, false);

    expect(seen.size).toBe(MAX_PROCESSED_EVENTS / 2);
  });
});
