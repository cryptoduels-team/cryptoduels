import { describe, expect, it, vi } from 'vitest';
import { createShutdownHandler, runGracefulShutdown } from './shutdown.js';

describe('createShutdownHandler', () => {
  it('runs the shutdown steps only once across repeated signals', async () => {
    const steps = vi.fn().mockResolvedValue(undefined);
    const onStart = vi.fn();
    const shutdown = createShutdownHandler({ timeoutMs: 60_000, steps, onStart, exit: vi.fn() });

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    await shutdown('SIGTERM');

    expect(steps).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith('SIGTERM');
  });
});

describe('runGracefulShutdown', () => {
  it('clears the watchdog and exits 0 when every step resolves', async () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    const steps = vi.fn().mockResolvedValue(undefined);

    await runGracefulShutdown({ signal: 'SIGTERM', timeoutMs: 1_000, steps, exit });
    expect(exit).toHaveBeenCalledWith(0);

    // Disarmed: advancing past the deadline must not trigger the watchdog.
    vi.advanceTimersByTime(5_000);
    expect(exit).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('forces exit 1 and leaves the watchdog armed when a step rejects', async () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    const steps = vi.fn().mockRejectedValue(new Error('drain failed'));

    await runGracefulShutdown({ signal: 'SIGTERM', timeoutMs: 1_000, steps, exit });
    expect(exit).toHaveBeenCalledWith(1);

    // Watchdog stays armed: the hung deadline still fires a second force-exit.
    vi.advanceTimersByTime(5_000);
    expect(exit).toHaveBeenCalledTimes(2);
    expect(exit).toHaveBeenLastCalledWith(1);
    vi.useRealTimers();
  });
});
