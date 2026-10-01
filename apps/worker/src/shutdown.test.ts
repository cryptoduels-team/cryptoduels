import { describe, expect, it, vi } from 'vitest';
import { logger } from './logger.js';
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

  it('clamps a non-positive timeout to the minimum instead of firing watchdog immediately', async () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    const steps = vi.fn().mockResolvedValue(undefined);

    // Zero timeout would have armed the watchdog at t=0, but the clamp
    // ensures we still have 1s before the watchdog fires.
    await runGracefulShutdown({ signal: 'SIGTERM', timeoutMs: 0, steps, exit });

    // steps resolved → watchdog disarmed, exit(0) called
    expect(exit).toHaveBeenCalledWith(0);
    expect(exit).toHaveBeenCalledTimes(1);

    // Advancing past even the clamped deadline must not trigger the watchdog.
    vi.advanceTimersByTime(2_000);
    expect(exit).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it('logs a warning when the raw timeout was non-positive', async () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    const steps = vi.fn().mockResolvedValue(undefined);
    const warnSpy = vi.spyOn(logger, 'warn');

    await runGracefulShutdown({ signal: 'SIGTERM', timeoutMs: -500, steps, exit });

    expect(exit).toHaveBeenCalledWith(0);
    expect(warnSpy).toHaveBeenCalledWith('worker:shutdown_timeout_clamped', {
      rawTimeoutMs: -500,
      clampedTo: 1_000,
      hint: 'Non-positive shutdown timeout was clamped. Review the caller.',
    });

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
