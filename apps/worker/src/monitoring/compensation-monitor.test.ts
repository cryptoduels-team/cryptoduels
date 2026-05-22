/**
 * CompensationMonitor unit tests — ensures escalation incidents are logged
 * and recorded when CompensationEscalation domain events fire.
 *
 * Uses the REAL TypedEventBus (no mock) so the bus contract is exercised.
 * Logger is spied via vi.spyOn to verify canonical JSON logging.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, PLAYER_C } from '../__tests__/factories/constants.js';
import { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import { CompensationMonitor } from './compensation-monitor.js';

const SAMPLE_PAYLOAD = {
  player: PLAYER_A,
  error: 'Redis connection refused',
  step: 'clearDuel',
} as const;

describe('CompensationMonitor', () => {
  let bus: TypedEventBus;
  let monitor: CompensationMonitor;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bus = new TypedEventBus();
    monitor = new CompensationMonitor(bus);
    errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    monitor.start();
  });

  afterEach(() => {
    monitor.stop();
    vi.restoreAllMocks();
  });

  // CM.1 — logger.error called with canonical action + fields
  it('CM.1: emits logger.error with action "compensation:escalation" and the player/error/step fields', () => {
    bus.emit('CompensationEscalation', SAMPLE_PAYLOAD);

    expect(errorSpy).toHaveBeenCalledOnce();
    expect(errorSpy).toHaveBeenCalledWith('compensation:escalation', {
      player: PLAYER_A,
      error: 'Redis connection refused',
      step: 'clearDuel',
    });
  });

  // CM.2 — incident persisted and recoverable
  it('CM.2: records the affected player and is retrievable via getEscalations()', () => {
    bus.emit('CompensationEscalation', SAMPLE_PAYLOAD);

    const escalations = monitor.getEscalations();
    expect(escalations).toHaveLength(1);
    expect(escalations[0]).toMatchObject({
      player: PLAYER_A,
      error: 'Redis connection refused',
      step: 'clearDuel',
    });
  });

  // CM.3 — multiple distinct players, all recorded (no dedup)
  it('CM.3: records two escalations from distinct players independently', () => {
    bus.emit('CompensationEscalation', { player: PLAYER_A, error: 'err1', step: 'clearDuel' });
    bus.emit('CompensationEscalation', { player: PLAYER_B, error: 'err2', step: 'requeue' });

    const escalations = monitor.getEscalations();
    expect(escalations).toHaveLength(2);
    expect(escalations[0].player).toBe(PLAYER_A);
    expect(escalations[1].player).toBe(PLAYER_B);
    expect(monitor.size).toBe(2);
  });

  // CM.4 — stop() unsubscribes, subsequent emissions are ignored
  it('CM.4: after stop(), subsequent emissions are not recorded or logged', () => {
    // Emit once while active to establish a baseline
    bus.emit('CompensationEscalation', SAMPLE_PAYLOAD);
    expect(monitor.size).toBe(1);
    const callsBeforeStop = errorSpy.mock.calls.length;

    monitor.stop();
    errorSpy.mockClear(); // reset spy count for post-stop assertions

    bus.emit('CompensationEscalation', { player: PLAYER_B, error: 'late', step: 'clearDuel' });

    expect(monitor.size).toBe(1); // unchanged
    expect(errorSpy).not.toHaveBeenCalled();
    // Silence the unused variable warning — we use callsBeforeStop to document intent
    void callsBeforeStop;
  });

  // CM.5a — handler never throws, even with edge-case data
  it('CM.5a: handler does not throw with edge-case payload (empty strings, zero address)', () => {
    const edgePayload = {
      player: '0x0000000000000000000000000000000000000000' as `0x${string}`,
      error: '',
      step: '',
    };

    // If the handler threw, TypedEventBus would catch it and log bus:subscriber_error.
    // We assert it does NOT log that action — only compensation:escalation is logged.
    expect(() => bus.emit('CompensationEscalation', edgePayload)).not.toThrow();
    expect(errorSpy).toHaveBeenCalledWith('compensation:escalation', expect.any(Object));
    // bus:subscriber_error must NOT have been logged
    const calls = errorSpy.mock.calls as [string, ...unknown[]][];
    const hasSubscriberError = calls.some(([action]) => action === 'bus:subscriber_error');
    expect(hasSubscriberError).toBe(false);
  });

  // CM.5b — subscribing the monitor does not affect sibling subscribers on the same event
  it('CM.5b: sibling subscriber on same event also fires when monitor is active', () => {
    const siblingHandler = vi.fn();
    bus.on('CompensationEscalation', siblingHandler);

    bus.emit('CompensationEscalation', SAMPLE_PAYLOAD);

    // Monitor recorded it
    expect(monitor.size).toBe(1);
    // Sibling also received it
    expect(siblingHandler).toHaveBeenCalledOnce();
    expect(siblingHandler).toHaveBeenCalledWith(SAMPLE_PAYLOAD);
  });

  // getEscalations() — snapshot is immutable (mutating returned array does not affect internal state)
  it('snapshot from getEscalations() is independent of internal state', () => {
    bus.emit('CompensationEscalation', SAMPLE_PAYLOAD);

    const snapshot = monitor.getEscalations();
    // Force-cast to mutable to attempt mutation
    (snapshot as Array<unknown>).push({ player: PLAYER_C, error: 'injected', step: 'none' });

    // Internal state must be unaffected
    expect(monitor.size).toBe(1);
    expect(monitor.getEscalations()).toHaveLength(1);
  });
});
