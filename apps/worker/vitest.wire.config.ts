/**
 * Wire-level tests: they execute the real Redis Lua scripts against a live server.
 *
 * They live in their own config on purpose. The default `vitest run` must never
 * depend on a Redis being up, and a red wire test must not block the ordinary
 * suite while it is being investigated — it gets its own command and its own
 * signal:
 *
 *   pnpm --filter @cryptoduels/worker test:wire
 *
 * Each file skips itself when no server is reachable, so a machine without Redis
 * still runs the command successfully.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.wire.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    environment: 'node',
    pool: 'forks',
    detectAsyncLeaks: false,
    setupFiles: ['./test/setup.ts'],
    testTimeout: 20_000,
  },
});
