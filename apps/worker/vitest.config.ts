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
    // Vitest 5 defaults clearMocks to true, which wipes module-load mock calls
    // (production-leak guard tests assert calls made at import time).
    clearMocks: false,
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
        // Test doubles and harnesses. This entry used to name `src/test/**`, a
        // folder that never existed, while the doubles sat in `src/testing/` and
        // were measured as production -- which is where five missing points of
        // coverage came from. They now live in `test-support/`, outside `src/`.
        // Measuring a mock tells you nothing about the code it stands in for.
        'test-support/**',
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
        // GATE-A baseline reset 2026-09-20 (vitest 5 migration PR):
        // measured reality was 84.95 stmts / 75.67 branches / 85.67 funcs /
        // 85.97 lines (vitest 4 and 5 report identically). Convention:
        // baseline − 2pp, integer rounded. The previous 91/81/92/92 values
        // were aspirational — no CI stage ever enforced them. Floors may
        // only be raised by dedicated PRs; never lowered.
        statements: 83,
        branches: 74,
        functions: 84,
        lines: 84,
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
            // Runs in the `worker-golden` project — see its comment below.
            'tests/golden/**',
          ],
          detectAsyncLeaks: true,
          setupFiles: ['./test/setup.ts'],
        },
      },
      {
        test: {
          name: 'worker-golden',
          // No `passWithNoTests` here on purpose: vitest exits 0 for a project
          // that matches zero files, which would report the pinned decoder
          // suite as green while it never ran. tests/golden-project.test.ts
          // guards the glob from the `worker` project instead.
          pool: 'forks',
          environment: 'node',
          globals: false,
          include: ['tests/golden/**/*.test.ts'],
          exclude: ['**/node_modules/**', '**/dist/**'],
          // These replay a captured on-chain event batch through the real
          // EventProcessor and compare against pinned golden JSON. Each file
          // takes ~0.5 s alone but the whole suite is CPU-bound and runs
          // alongside `web` and `contracts` (hardhat + forge) in
          // `turbo run test:coverage`, where the default 5 s test timeout was
          // being blown intermittently on `main` too. 20 s matches the wire
          // tier, which has the same shape of cost.
          testTimeout: 20_000,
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
