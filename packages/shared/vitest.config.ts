import { defineConfig } from 'vitest/config';

/**
 * Coverage thresholds — F3-G1/F3-G3 GATE-A (TDD-ROADMAP).
 *
 * Baseline measured 2026-05-12 post F3-G3 (with types/* and index.ts excluded):
 *   statements 100% / branches 100% / functions 100% / lines 100%
 *
 * F3-G3 landed property tests for `constants/tiers.ts` (USDC tier math
 * BigInt-exact, 4 INV-X), example tests for `constants/games.ts` (frozen
 * registry + slug/name uniqueness + GAME_LABELS/DURATIONS consistency), and
 * `constants/addresses.ts` (chainId mapping + USDC/VRF gate + freeze deep),
 * plus the pre-existing `validation/normalize-address.{test,property.test}.ts`.
 * That pulled the baseline from 9.09% lines to 100% lines in one PR.
 *
 * Threshold floor set to 90 / 90 / 90 / 90 — well above the realistic regression
 * line: a NEW file landing without tests would drop us below 90% the moment it
 * has more than ~1 LoC. Branches is now a real metric (no longer 0/0=100%).
 *
 * Plan GATE-A++: keep 100% live as long as `constants/` and `validation/` stay
 * pure. If `shared` ever takes a runtime dependency the threshold must be
 * re-baselined — see TDD-ROADMAP.md Phase 3 evolution rules.
 */
export default defineConfig({
  test: {
    // Vitest 5 defaults clearMocks to true, which wipes module-load mock calls
    // (production-leak guard tests assert calls made at import time).
    clearMocks: false,
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    exclude: ['**/*.property.test.ts'],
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
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
      },
    },
  },
});
