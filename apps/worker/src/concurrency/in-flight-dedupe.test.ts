import { describe, expect, it, vi } from 'vitest';
import { InFlightDedupe } from './in-flight-dedupe.js';

describe('InFlightDedupe', () => {
  it('accepts first enqueue and rejects duplicate', () => {
    const dedupe = new InFlightDedupe();

    const handler1 = vi.fn().mockResolvedValue(undefined);
    const handler2 = vi.fn().mockResolvedValue(undefined);

    const r1 = dedupe.enqueue('resolve:duel1', handler1);
    const r2 = dedupe.enqueue('resolve:duel1', handler2);

    expect(r1).toBe(true);
    expect(r2).toBe(false);
  });

  it('allows same operation after previous completes', async () => {
    const dedupe = new InFlightDedupe();

    // biome-ignore lint/suspicious/noConfusingVoidType: `(value: void) => void` is the Promise executor resolver signature — `() => void` is not assignable and breaks the build (TS2554)
    let resolve: ((value: void) => void) | undefined;
    const blocker = new Promise<void>((r) => {
      resolve = r;
    });

    const handler1 = vi.fn().mockImplementation(() => blocker);
    const handler2 = vi.fn().mockResolvedValue(undefined);

    dedupe.enqueue('resolve:duel1', handler1);
    expect(dedupe.size).toBe(1);

    resolve?.();
    await blocker;

    const r2 = dedupe.enqueue('resolve:duel1', handler2);
    expect(r2).toBe(true);
  });

  it('removes key on handler error', async () => {
    const dedupe = new InFlightDedupe();

    const handler = vi.fn().mockRejectedValue(new Error('fail'));

    dedupe.enqueue('resolve:duel1', handler);
    expect(dedupe.size).toBe(1);

    // Wait for handler to complete (reject)
    await vi.waitFor(() => expect(dedupe.size).toBe(0));
  });

  it('tracks size of active operations', () => {
    const dedupe = new InFlightDedupe();

    expect(dedupe.size).toBe(0);

    dedupe.enqueue('resolve:duel1', vi.fn().mockResolvedValue(undefined));
    expect(dedupe.size).toBe(1);

    dedupe.enqueue('resolve:duel2', vi.fn().mockResolvedValue(undefined));
    expect(dedupe.size).toBe(2);
  });
});
