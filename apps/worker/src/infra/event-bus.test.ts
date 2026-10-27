/**
 * TypedEventBus unit tests — domain event pub/sub with error isolation.
 *
 * Verifies: multi-subscriber dispatch, sync/async error isolation,
 * on/off lifecycle, once semantics, listenerCount, removeAllListeners.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, TIER_1 } from '../__tests__/factories/constants.js';
import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';
import { TypedEventBus } from './event-bus.js';

let capture: WideEventCapture;

// ── Mocks ──────────────────────────────────────────────────────────────

// ── Helpers ────────────────────────────────────────────────────────────

const MATCH_PAYLOAD = {
  player1: PLAYER_A,
  player2: PLAYER_B,
  tierId: TIER_1,
  gameType: COIN_FLIP,
  player1WaitMs: 100,
  player2WaitMs: 200,
} as const;

// ── Tests ──────────────────────────────────────────────────────────────

describe('TypedEventBus', () => {
  let bus: TypedEventBus;

  beforeEach(() => {
    capture = captureWideEvents();
    vi.useFakeTimers();
    vi.clearAllMocks();
    bus = new TypedEventBus();
  });

  afterEach(() => {
    capture.stop();
    bus.removeAllListeners();
    vi.useRealTimers();
  });

  // EB.1: emit calls all registered subscribers for an event
  it('EB.1: emit calls all registered subscribers for an event', () => {
    const sub1 = vi.fn();
    const sub2 = vi.fn();
    const sub3 = vi.fn();

    bus.on('PlayerMatched', sub1);
    bus.on('PlayerMatched', sub2);
    bus.on('PlayerMatched', sub3);

    bus.emit('PlayerMatched', MATCH_PAYLOAD);

    expect(sub1).toHaveBeenCalledOnce();
    expect(sub1).toHaveBeenCalledWith(MATCH_PAYLOAD);
    expect(sub2).toHaveBeenCalledOnce();
    expect(sub2).toHaveBeenCalledWith(MATCH_PAYLOAD);
    expect(sub3).toHaveBeenCalledOnce();
    expect(sub3).toHaveBeenCalledWith(MATCH_PAYLOAD);
  });

  // EB.2: async subscriber throws — error caught, other subscribers still called
  it('EB.2: async subscriber that throws — error caught, others still called', async () => {
    const sub1 = vi.fn();
    const failingSub = vi.fn().mockRejectedValue(new Error('async boom'));
    const sub3 = vi.fn();

    bus.on('PlayerMatched', sub1);
    bus.on('PlayerMatched', failingSub);
    bus.on('PlayerMatched', sub3);

    bus.emit('PlayerMatched', MATCH_PAYLOAD);

    // Let microtask queue flush so the .catch() handler runs
    await vi.advanceTimersByTimeAsync(0);

    // All three subscribers were invoked
    expect(sub1).toHaveBeenCalledOnce();
    expect(failingSub).toHaveBeenCalledOnce();
    expect(sub3).toHaveBeenCalledOnce();

    // Async error logged
    expect(capture.fields('error', 'bus:async_subscriber_error')).toContainEqual({
      event: 'PlayerMatched',
      error: 'async boom',
    });
  });

  // EB.3: sync subscriber throws — error caught, other subscribers still called
  it('EB.3: sync subscriber that throws — error caught, others still called', () => {
    const sub1 = vi.fn();
    const failingSub = vi.fn().mockImplementation(() => {
      throw new Error('sync boom');
    });
    const sub3 = vi.fn();

    bus.on('PlayerMatched', sub1);
    bus.on('PlayerMatched', failingSub);
    bus.on('PlayerMatched', sub3);

    bus.emit('PlayerMatched', MATCH_PAYLOAD);

    // All three subscribers were invoked despite sync throw
    expect(sub1).toHaveBeenCalledOnce();
    expect(failingSub).toHaveBeenCalledOnce();
    expect(sub3).toHaveBeenCalledOnce();

    // Sync error logged
    expect(capture.fields('error', 'bus:subscriber_error')).toContainEqual({
      event: 'PlayerMatched',
      error: 'sync boom',
    });
  });

  // EB.4: on + off (unsubscribe) — subscriber removed, no longer called
  it('EB.4: unsubscribe function removes subscriber', () => {
    const sub = vi.fn();

    const unsub = bus.on('PlayerMatched', sub);

    // First emit — subscriber called
    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    expect(sub).toHaveBeenCalledOnce();

    // Unsubscribe
    unsub();

    // Second emit — subscriber NOT called again
    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    expect(sub).toHaveBeenCalledOnce(); // still 1
  });

  // EB.5: once — subscriber called exactly once, then auto-removed
  it('EB.5: once subscriber fires exactly once', () => {
    const sub = vi.fn();

    bus.once('PlayerMatched', sub);

    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    bus.emit('PlayerMatched', MATCH_PAYLOAD);

    expect(sub).toHaveBeenCalledOnce();
    expect(sub).toHaveBeenCalledWith(MATCH_PAYLOAD);
  });

  // EB.6: listenerCount returns correct count
  it('EB.6: listenerCount reflects registered subscribers', () => {
    expect(bus.listenerCount('PlayerMatched')).toBe(0);

    const unsub1 = bus.on('PlayerMatched', vi.fn());
    expect(bus.listenerCount('PlayerMatched')).toBe(1);

    const unsub2 = bus.on('PlayerMatched', vi.fn());
    expect(bus.listenerCount('PlayerMatched')).toBe(2);

    unsub1();
    expect(bus.listenerCount('PlayerMatched')).toBe(1);

    unsub2();
    expect(bus.listenerCount('PlayerMatched')).toBe(0);
  });

  // EB.7: removeAllListeners clears all subscribers for all events
  it('EB.7: removeAllListeners clears all subscribers', () => {
    bus.on('PlayerMatched', vi.fn());
    bus.on('PlayerMatched', vi.fn());
    bus.on('DuelCreated', vi.fn());

    expect(bus.listenerCount('PlayerMatched')).toBe(2);
    expect(bus.listenerCount('DuelCreated')).toBe(1);

    bus.removeAllListeners();

    expect(bus.listenerCount('PlayerMatched')).toBe(0);
    expect(bus.listenerCount('DuelCreated')).toBe(0);
  });

  // ── L2: EventBus once+throw ──────────────────────────────────────────

  it('L2.1 — once handler that throws does not crash emit (error isolated)', () => {
    const throwingHandler = vi.fn().mockImplementation(() => {
      throw new Error('once boom');
    });
    const normalHandler = vi.fn();

    bus.once('PlayerMatched', throwingHandler);
    bus.on('PlayerMatched', normalHandler);

    // Should not throw despite once handler throwing
    expect(() => bus.emit('PlayerMatched', MATCH_PAYLOAD)).not.toThrow();

    expect(throwingHandler).toHaveBeenCalledOnce();
    expect(normalHandler).toHaveBeenCalledOnce();
    expect(capture.fields('error', 'bus:subscriber_error')).toContainEqual({
      event: 'PlayerMatched',
      error: 'once boom',
    });
  });

  it('L2.2 — once handler auto-unsubscribes after first invocation even if it throws', () => {
    const throwingHandler = vi.fn().mockImplementation(() => {
      throw new Error('once throw');
    });

    bus.once('PlayerMatched', throwingHandler);

    // First emit — handler fires and throws
    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    expect(throwingHandler).toHaveBeenCalledOnce();

    // Second emit — handler should NOT fire (auto-unsubscribed)
    bus.emit('PlayerMatched', MATCH_PAYLOAD);
    expect(throwingHandler).toHaveBeenCalledOnce(); // still 1

    // Listener count should be 0
    expect(bus.listenerCount('PlayerMatched')).toBe(0);
  });

  // EB.8: emit with no subscribers — no error (no-op), logs debug
  it('EB.8: emit with no subscribers is a no-op that logs debug', () => {
    // Should not throw
    expect(() => bus.emit('PlayerMatched', MATCH_PAYLOAD)).not.toThrow();

    // Logs debug about no listeners
    expect(capture.fields('debug', 'bus:no_listeners')).toContainEqual({
      event: 'PlayerMatched',
    });
  });
});
