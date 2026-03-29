/**
 * Rate limiter tests — token bucket per connection.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkRateLimit } from './rate-limiter.js';
import { WebSocket } from 'ws';

// Minimal mock of WebSocket for WeakMap key
function createMockWs(): WebSocket {
  return {} as WebSocket;
}

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('allows messages within capacity', () => {
    const ws = createMockWs();
    expect(checkRateLimit(ws, 'queue:join')).toBe(true);
    expect(checkRateLimit(ws, 'queue:join')).toBe(true);
    expect(checkRateLimit(ws, 'queue:join')).toBe(true);
  });

  it('rejects messages when bucket is empty', () => {
    const ws = createMockWs();
    // Exhaust the 3-capacity bucket
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');

    expect(checkRateLimit(ws, 'queue:join')).toBe(false);
  });

  it('refills tokens over time', () => {
    const ws = createMockWs();
    // Exhaust
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');
    expect(checkRateLimit(ws, 'queue:join')).toBe(false);

    // Advance 1 second (refillRate = 1/sec for queue:join)
    vi.advanceTimersByTime(1000);
    expect(checkRateLimit(ws, 'queue:join')).toBe(true);
  });

  it('uses default bucket for unknown message types', () => {
    const ws = createMockWs();
    // Default capacity is 10
    for (let i = 0; i < 10; i++) {
      expect(checkRateLimit(ws, 'unknown_type')).toBe(true);
    }
    expect(checkRateLimit(ws, 'unknown_type')).toBe(false);
  });

  it('maintains separate buckets per connection', () => {
    const ws1 = createMockWs();
    const ws2 = createMockWs();

    // Exhaust ws1
    checkRateLimit(ws1, 'queue:join');
    checkRateLimit(ws1, 'queue:join');
    checkRateLimit(ws1, 'queue:join');
    expect(checkRateLimit(ws1, 'queue:join')).toBe(false);

    // ws2 should still have capacity
    expect(checkRateLimit(ws2, 'queue:join')).toBe(true);
  });

  it('maintains separate buckets per message type', () => {
    const ws = createMockWs();

    // Exhaust queue:join
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');
    checkRateLimit(ws, 'queue:join');
    expect(checkRateLimit(ws, 'queue:join')).toBe(false);

    // queue:leave should still have capacity
    expect(checkRateLimit(ws, 'queue:leave')).toBe(true);
  });

  vi.useRealTimers();
});
