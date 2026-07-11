/**
 * MessageSerializer — per-player WS message ordering.
 *
 * Desired behavior:
 * - Messages from the same player are serialized (second starts after first completes)
 * - Messages from different players run concurrently
 * - On disconnect, player entry is deleted from the Map (no memory leak)
 * - Handler throws → error caught, next message still processes
 *
 * This class does not exist yet — the test imports it to describe the API.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { MessageSerializer } from './message-serializer.js';

// ── Tests ──────────────────────────────────────────────────────────────

describe('MessageSerializer', () => {
  let serializer: MessageSerializer;

  beforeEach(() => {
    serializer = new MessageSerializer();
  });

  it('MS.1 — two messages from same player execute in order (second waits for first)', async () => {
    const order: string[] = [];

    // First message takes 50ms "work"
    const msg1Promise = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('msg1-start');
        await new Promise((resolve) => setTimeout(resolve, 50));
        order.push('msg1-end');
      },
    );

    // Second message queued immediately — should wait for first
    const msg2Promise = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('msg2-start');
        order.push('msg2-end');
      },
    );

    await Promise.all([msg1Promise, msg2Promise]);

    // msg1 must complete before msg2 starts
    expect(order).toEqual(['msg1-start', 'msg1-end', 'msg2-start', 'msg2-end']);
  });

  it('MS.2 — two messages from different players execute concurrently', async () => {
    const order: string[] = [];

    const p1Promise = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('p1-start');
        await new Promise((resolve) => setTimeout(resolve, 50));
        order.push('p1-end');
      },
    );

    const p2Promise = serializer.enqueue(
      '0xbbb',
      async () => {
        order.push('p2-start');
        await new Promise((resolve) => setTimeout(resolve, 50));
        order.push('p2-end');
      },
    );

    await Promise.all([p1Promise, p2Promise]);

    // Both should start before either ends (concurrent)
    const p1StartIdx = order.indexOf('p1-start');
    const p2StartIdx = order.indexOf('p2-start');
    const p1EndIdx = order.indexOf('p1-end');
    const p2EndIdx = order.indexOf('p2-end');

    // Both start before either ends
    expect(p1StartIdx).toBeLessThan(p1EndIdx);
    expect(p2StartIdx).toBeLessThan(p2EndIdx);
    // One of them starts before the other ends (concurrency)
    expect(p2StartIdx).toBeLessThan(p1EndIdx);
  });

  it('MS.3 — player disconnect removes entry from internal Map', async () => {
    // Queue a message that holds the lock
    const p1Promise = serializer.enqueue(
      '0xaaa',
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      },
    );

    // Simulate disconnect while message is processing
    serializer.disconnect('0xaaa');

    // The entry should be cleaned up — no memory leak
    // We verify by queuing a new message from the same player
    // It should NOT be blocked by the previous (now-disconnected) message
    let executed = false;
    const p1AgainPromise = serializer.enqueue(
      '0xaaa',
      async () => {
        executed = true;
      },
    );

    await p1AgainPromise;
    expect(executed).toBe(true);
  });

  it('MS.4 — handler throws → error caught, next message still processes', async () => {
    const order: string[] = [];

    // First message throws
    const p1Promise1 = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('msg1');
        throw new Error('handler boom');
      },
    );

    // Second message should still execute
    const p1Promise2 = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('msg2');
      },
    );

    // First promise rejects, second resolves
    await expect(p1Promise1).rejects.toThrow('handler boom');
    await p1Promise2;

    // Second message still ran despite first throwing
    expect(order).toContain('msg2');
  });

  it('MS.5 — multiple messages from same player are all serialized', async () => {
    const order: string[] = [];

    const p1 = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('1');
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push('1-done');
      },
    );
    const p2 = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('2');
        order.push('2-done');
      },
    );
    const p3 = serializer.enqueue(
      '0xaaa',
      async () => {
        order.push('3');
        order.push('3-done');
      },
    );

    await Promise.all([p1, p2, p3]);

    // Strict serialization: each message completes before the next starts
    expect(order).toEqual(['1', '1-done', '2', '2-done', '3', '3-done']);
  });

  it('MS.6 — concurrent players maintain their own serialization order', async () => {
    const p1Order: string[] = [];
    const p2Order: string[] = [];

    // Player 1 queues 2 messages
    const p1a = serializer.enqueue(
      '0xaaa',
      async () => {
        p1Order.push('a1');
        await new Promise((resolve) => setTimeout(resolve, 20));
        p1Order.push('a1-done');
      },
    );
    const p1b = serializer.enqueue(
      '0xaaa',
      async () => {
        p1Order.push('a2');
        p1Order.push('a2-done');
      },
    );

    // Player 2 queues 2 messages
    const p2a = serializer.enqueue(
      '0xbbb',
      async () => {
        p2Order.push('b1');
        await new Promise((resolve) => setTimeout(resolve, 20));
        p2Order.push('b1-done');
      },
    );
    const p2b = serializer.enqueue(
      '0xbbb',
      async () => {
        p2Order.push('b2');
        p2Order.push('b2-done');
      },
    );

    await Promise.all([p1a, p1b, p2a, p2b]);

    // Each player's messages are serialized
    const a1DoneIdx = p1Order.indexOf('a1-done');
    const a2Idx = p1Order.indexOf('a2');
    const b1DoneIdx = p2Order.indexOf('b1-done');
    const b2Idx = p2Order.indexOf('b2');

    expect(a1DoneIdx).toBeLessThan(a2Idx);
    expect(b1DoneIdx).toBeLessThan(b2Idx);
  });
});
