import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — F3-G1 observatorio GATE-B (TDD-ROADMAP).
 *
 * Baseline measured 2026-05-12 (with types/* and index.ts excluded):
 *   statements 9.09% / branches n/a / functions 25% / lines 9.09%
 *
 * The baseline IS the problem here, not the threshold. F3-G3 will land tests
 * for `constants/tiers.ts` (USDC tier math BigInt-exact) and
 * `constants/games.ts` (frozen registry validation) which will pull the
 * baseline to 80%+ in one PR. Until then the threshold floor is set just
 * below the current state so a NEW file with zero tests cannot land without
 * dragging the package average below this line.
 *
 * Plan to GATE-A 90%: F3-G3 (next Phase 3 item) — see TDD-ROADMAP.md.
 */
export default defineConfig({
  test: {
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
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
        '**/types/**',
        'src/index.ts',
        'src/testing/**',
      ],
      thresholds: {
        statements: 5,
        branches: 100,
        functions: 20,
        lines: 5,
      },
    },
  },
});
