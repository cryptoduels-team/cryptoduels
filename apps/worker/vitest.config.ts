import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — baseline−2pp, integer rounded.
 * Baseline 2026-05-14: statements 93 / branches 83 / functions 94 / lines 94.
 * History: see `git log apps/worker/vitest.config.ts` + engram `coverage/*`.
 */
export default defineConfig({
  test: {
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.wire.test.ts', '**/*.property.test.ts'],
    detectAsyncLeaks: true,
    setupFiles: ['./test/setup.ts'],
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
  },
});