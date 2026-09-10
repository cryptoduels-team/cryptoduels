/**
 * Global test cleanup — called after each test file.
 *
 * Ensures timers, mocks, and spies are reset between test files.
 * Combined with `detectAsyncLeaks: true` in vitest.config.ts, this
 * prevents async resource leaks from cascading across tests.
 */
import { afterAll, vi } from 'vitest';

afterAll(() => {
  // Restore timers (in case any test left fake timers active)
  vi.useRealTimers();
  vi.clearAllTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
