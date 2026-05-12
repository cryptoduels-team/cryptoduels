import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — F3-G1 observatorio GATE-B (TDD-ROADMAP).
 *
 * Baseline measured 2026-05-12 (post-react-doctor cleanup tour, with
 * property.test.ts + types.ts + src/test/** correctly excluded — earlier
 * raw scans were inflated because property tests counted as cover):
 *   statements 85.31% / branches 74.88% / functions 86.58% / lines 86.07%
 *
 * Threshold strategy: baseline - 2pp tolerance. The PR that bumps the floor
 * must update both the numbers AND the baseline date. Crossing the threshold
 * DOWNWARD fails CI (the regression you wanted to catch). Crossing UPWARD is
 * the natural state — periodically tighten thresholds via PR.
 *
 * Plan to GATE-A 90%+ lines: 1-2 sprints of organic growth (the test/source
 * ratio is already 141%, so there is room above the floor without new tests
 * — current uncovered is mostly error paths in `ws/server.ts` and
 * `ws/commands/chess-{draw,resign}.ts`), then bump in one dedicated PR with
 * the baseline measurement as evidence.
 */
export default defineConfig({
  test: {
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.wire.test.ts'],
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
      ],
      thresholds: {
        statements: 83,
        branches: 72,
        functions: 84,
        lines: 84,
      },
    },
  },
});
