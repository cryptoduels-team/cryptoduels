import { defineConfig } from 'vitest/config';

// Wire-level integration tests run against a REAL Redis (Memurai locally,
// real Redis in CI). The *.wire.test.ts suffix is dedicated to this category
// — distinct from the preexisting *.integration.test.ts which means
// "real components, mocked infrastructure" (e.g. reconcile.integration.test.ts).
//
// Run via: pnpm --filter worker test:integration
//
// Tests skip automatically (top-level TCP probe in each file) if no Redis is
// reachable at REDIS_URL (default: redis://localhost:6379), so the command is
// safe to invoke even on machines without Memurai installed.
export default defineConfig({
  test: {
    // Vitest 5 defaults clearMocks to true, which wipes module-load mock calls
    // (production-leak guard tests assert calls made at import time).
    clearMocks: false,
    pool: 'forks',
    // Single-fork: tests share Memurai DB 15; concurrent forks would collide.
    // Vitest 4 moved poolOptions to top-level — `maxWorkers: 1, isolate: false`
    // is the canonical replacement for the legacy `singleFork: true` option.
    maxWorkers: 1,
    isolate: false,
    environment: 'node',
    globals: false,
    include: ['src/**/*.wire.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 30_000,
    hookTimeout: 15_000,
  },
});
