import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — baseline−2pp, integer rounded.
 * Baseline 2026-05-14: statements 93 / branches 83 / functions 94 / lines 94.
 * History: see `git log apps/worker/vitest.config.ts` + engram `coverage/*`.
 *
 * Projects split (2026-09-03): p-limit 7.3.1/7.3.2 leaves internal gate
 * promises pending forever after `clearQueue()` with `rejectOnClear: true`
 * (upstream defect — caller promises reject with AbortError, but the
 * library's internal `new Promise(internalResolve => ...)` gate promise in
 * `enqueue` is never settled, and 7.3.2 does not fix it). Those unsettleable
 * library-internal promises trip `detectAsyncLeaks` in
 * `src/concurrency/p-limit-usage.test.ts`, so that single file runs in its
 * own project with the detector off. Every other file keeps the strict
 * zero-leak gate. Track: engram `tech-debt/worker/p-limit-leak-gate`.
 */
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.test.ts',
        '**/*.spec.ts',
        '**/*.property.test.ts',
        '**/*.wire.test.ts',
        '**/types.ts',
        'src/test/**',
        // Test factories (live under src/__tests__/ but are test infra, not production)
        'src/__tests__/**',
        // Composition root — orchestrates wiring of Redis/RPC/HTTP/WS. Its
        // value is integration, not unit-level: covering it would require
        // booting the full server. We keep it lean (delegations only) and
        // verify via E2E (F2-P0). Equivalent to standard Node.js convention
        // of excluding `index.ts` from coverage thresholds.
        'src/index.ts',
      ],
      thresholds: {
        statements: 91,
        branches: 81,
        functions: 92,
        lines: 92,
      },
    },
    projects: [
      {
        test: {
          name: 'worker',
          pool: 'forks',
          environment: 'node',
          globals: false,
          include: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'tests/**/*.test.ts'],
          exclude: [
            '**/node_modules/**',
            '**/dist/**',
            '**/*.wire.test.ts',
            '**/*.property.test.ts',
            // Runs in the `worker-leak-exempt` project — see file header.
            'src/concurrency/p-limit-usage.test.ts',
          ],
          detectAsyncLeaks: true,
          setupFiles: ['./test/setup.ts'],
        },
      },
      {
        test: {
          name: 'worker-leak-exempt',
          pool: 'forks',
          environment: 'node',
          globals: false,
          include: ['src/concurrency/p-limit-usage.test.ts'],
          exclude: ['**/node_modules/**', '**/dist/**'],
          // p-limit 7.3.1/7.3.2 upstream defect: internal gate promises are
          // never settled after `clearQueue()` with `rejectOnClear: true`.
          // Nothing observable leaks from the public API — see the test file
          // header. Remove this project once upstream fixes the internals.
          detectAsyncLeaks: false,
          setupFiles: ['./test/setup.ts'],
        },
      },
    ],
  },
});
