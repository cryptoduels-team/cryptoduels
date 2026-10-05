/**
 * Unit tests for startChainIdWatch — periodic drift detection after boot.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startChainIdWatch } from './clients.js';

describe('startChainIdWatch', () => {
  const EXPECTED_CHAIN_ID = 2020;
  const mockPublicClient = { getChainId: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('fires onDrift once when chain drifts', async () => {
    const onDrift = vi.fn();
    mockPublicClient.getChainId.mockResolvedValue(31337);

    const { stop } = startChainIdWatch(mockPublicClient, EXPECTED_CHAIN_ID, {
      intervalMs: 1000,
      onDrift,
    });

    // First interval — drift detected
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).toHaveBeenCalledTimes(1);
    expect(onDrift).toHaveBeenCalledWith(31337);

    // Second interval — still drifted, but already reported this episode
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).toHaveBeenCalledTimes(1);

    stop();
  });

  it('recovers silently when chain returns to expected', async () => {
    const onDrift = vi.fn();
    mockPublicClient.getChainId.mockResolvedValue(EXPECTED_CHAIN_ID);

    startChainIdWatch(mockPublicClient, EXPECTED_CHAIN_ID, {
      intervalMs: 1000,
      onDrift,
    });

    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).not.toHaveBeenCalled();
  });

  it('fires again after recovery and re-drift', async () => {
    const onDrift = vi.fn();
    mockPublicClient.getChainId
      .mockResolvedValueOnce(EXPECTED_CHAIN_ID) // first tick: OK
      .mockResolvedValueOnce(EXPECTED_CHAIN_ID) // second tick: OK (pre-drift)
      .mockResolvedValueOnce(31337) // third tick: drift
      .mockResolvedValueOnce(EXPECTED_CHAIN_ID) // fourth tick: recovery
      .mockResolvedValueOnce(31337); // fifth tick: re-drift

    const { stop } = startChainIdWatch(mockPublicClient, EXPECTED_CHAIN_ID, {
      intervalMs: 1000,
      onDrift,
    });

    // tick 1 — OK, no drift
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).not.toHaveBeenCalled();

    // tick 2 — still OK
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).not.toHaveBeenCalled();

    // tick 3 — drift fires once
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).toHaveBeenCalledTimes(1);
    expect(onDrift).toHaveBeenCalledWith(31337);

    // tick 4 — recovers
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).toHaveBeenCalledTimes(1);

    // tick 5 — re-drift fires again
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).toHaveBeenCalledTimes(2);
    expect(onDrift).toHaveBeenCalledWith(31337);

    stop();
  });

  it('only warns (does not throw) on transport errors', async () => {
    const onDrift = vi.fn();
    const testErr = new Error('connection refused');
    mockPublicClient.getChainId.mockRejectedValue(testErr);

    const consoleWarnSpy = vi.spyOn(console, 'warn');

    startChainIdWatch(mockPublicClient, EXPECTED_CHAIN_ID, {
      intervalMs: 1000,
      onDrift,
    });

    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled(); // logger handles this internally

    // Multiple errors should not accumulate drift callbacks
    await vi.advanceTimersByTimeAsync(1000);
    expect(onDrift).not.toHaveBeenCalled();

    // Restore
    consoleWarnSpy.mockRestore();
  });
});
