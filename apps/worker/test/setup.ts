/**
 * Global test cleanup — called after each test file.
 *
 * Ensures timers, mocks, and spies are reset between test files.
 * Combined with `detectAsyncLeaks: true` in vitest.config.ts, this
 * prevents async resource leaks from cascading across tests.
 */
import { afterAll, afterEach, vi } from 'vitest';

/**
 * Per-test timer cleanup. A test that enables fake timers must not leak them
 * into the next test of the same file, and `afterAll` below runs too late for
 * that (once per file). Doing it here means no individual `*.test.ts` needs its
 * own copy — this file is loaded by `setupFiles` for every worker project.
 */
afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  // Restore timers (in case any test left fake timers active)
  vi.useRealTimers();
  vi.clearAllTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
