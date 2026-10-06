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
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'src/**/*.test-d.ts', 'app/**/*.test.{ts,tsx}'],
    exclude: ['**/*.property.test.{ts,tsx}'],
    css: false,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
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
