import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Single source of truth for motion/react mocking. See the mock file
      // for the design contract and which symbols are stubbed.
      // motion v12 = rebrand of framer-motion (zero React API breaking changes).
      'motion/react': path.resolve(import.meta.dirname, 'src/test/__mocks__/motion.tsx'),
    },
  },
  test: {
    // Vitest 5 defaults clearMocks to true, which wipes module-load mock calls
    // (production-leak guard tests assert calls made at import time).
    clearMocks: false,
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    // Measured 2026-10-27: 286 test files as 270 isolated forks on a 28-core
    // Windows box spawn ~1.77 s each, so dynamic-import beforeAll hooks
    // (importWithMockMode / loadWsShell) starved past Vitest's 10 s/5 s
    // defaults while the suite itself finishes in ~49 s. With these limits the
    // full suite is deterministic 270/270 (also the ceiling the affected-tests
    // gate allows: 120 s). Not raised further without new measurements.
    hookTimeout: 30_000,
    testTimeout: 15_000,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'app/**/*.test.{ts,tsx}', 'src/**/*.test-d.ts'],
    exclude: ['**/*.property.test.{ts,tsx}'],
    css: false,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
      // The deployment configuration the suite runs against. Without it every test
      // ran with empty addresses and only passed because a `vi.mock` supplied
      // them — which meant a real config regression failed no test at all. Values
      // are the canonical Saigon entry from @cryptoduels/shared/constants/addresses
      // (the same pair .env.example ships).
      NEXT_PUBLIC_CHAIN_ID: '202601',
      NEXT_PUBLIC_USDC_ADDRESS: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77',
      NEXT_PUBLIC_VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
    },
    /**
     * Coverage thresholds — GATE-A enforced.
     *
     * Baseline reset 2026-09-20 (vitest 5 migration PR): measured reality
     * was 89.76 stmts / 85.82 branches / 90.06 funcs / 91.38 lines (vitest 4
     * and 5 report identically). Convention: floor = baseline − 2pp exact
     * (no integer rounding). The previous values (91.9/87.42/91.59/93.09,
     * vigencia 2026-05-14) were aspirational — no CI stage ever enforced
     * them. Floors may only be raised by dedicated PRs; never lowered.
     * Historical baselines live in `git log apps/web/vitest.config.mts` and
     * Engram (topic_key `coverage/*`).
     */
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/',
        'dist/',
        '.next/',
        '**/*.test.{ts,tsx}',
        '**/*.spec.{ts,tsx}',
        '**/*.property.test.{ts,tsx}',
        '**/*-test-harness.{ts,tsx}',
        '**/types.ts',
        'src/test/**',
        'src/**/*.d.ts',
      ],
      thresholds: {
        statements: 87.76,
        branches: 83.82,
        functions: 88.06,
        lines: 89.38,
      },
    },
  },
});
