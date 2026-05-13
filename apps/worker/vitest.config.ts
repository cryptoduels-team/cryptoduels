import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — F3-G1 GATE-A (TDD-ROADMAP).
 *
 * Baseline measured 2026-05-13 (post chess-draw/chess-resign/nonce lifecycle
 * tests + exclusion audit: `src/__tests__/**` test factories and `src/index.ts`
 * composition root removed from denominator as standard convention):
 *   statements 89.56% / branches 77.94% / functions 89.44% / lines 90.36%
 *
 * Threshold strategy: baseline - 2pp tolerance. The PR that bumps the floor
 * must update both the numbers AND the baseline date. Crossing the threshold
 * DOWNWARD fails CI (the regression you wanted to catch). Crossing UPWARD is
 * the natural state — periodically tighten thresholds via PR.
 *
 * GATE-A 90%+ lines: REACHED 2026-05-13 (PR #TBD). Next step is consolidating
 * branches above 80% — currently 77.94%, target 80%+ via additional focal
 * tests on `ws/server.ts` upgrade/connection branches (37 uncovered) and
 * `chess-draw.ts` drawOffer error paths. Avoid testing-for-coverage smells:
 * any new test must be a behavior spec, not a coverage probe.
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
        statements: 87,
        branches: 75,
        functions: 87,
        lines: 88,
      },
    },
  },
});
