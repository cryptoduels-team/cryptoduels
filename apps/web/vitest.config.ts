import path from 'node:path';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  resolve: {
    alias: {
      // Single source of truth for framer-motion mocking. See the mock file
      // for the design contract and which symbols are stubbed.
      'framer-motion': path.resolve(__dirname, 'src/test/__mocks__/framer-motion.tsx'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
    },
    /**
     * Coverage thresholds — GATE-A enforced.
     *
     * Vigent baseline: 2026-05-14 (PR feature/live-duel-content-coverage)
     *   statements 92.20% / branches 88.85% / functions 89.18% / lines 93.46%
     *
     * Floor = baseline − 2pp exact (no integer rounding). PRs that bump
     * coverage REPLACE the baseline here — they do not stack. Historical
     * baselines live in `git log apps/web/vitest.config.ts` and Engram
     * (topic_key `coverage/*`). Threshold downward = CI fail; upward via
     * dedicated PR.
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
        '**/types.ts',
        'src/test/**',
        'src/**/*.d.ts',
      ],
      thresholds: {
        statements: 90.2,
        branches: 86.85,
        functions: 87.18,
        lines: 91.46,
      },
    },
  },
});
