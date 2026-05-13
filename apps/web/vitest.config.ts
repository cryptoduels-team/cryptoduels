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
     * Coverage thresholds — F3-G1 observatorio GATE-B (TDD-ROADMAP).
     *
     * Baseline measured 2026-05-13 (post AmountInput + QuickAmountPills → 100/100/100/100
     * AND Web3Provider.tsx excluded as composition root):
     *   statements 46.75% / branches 35.46% / functions 38.46% / lines 47.06%
     *
     * Previous baseline 2026-05-13 (post useDepositFlow.ts → 100/100/100/100):
     *   statements 46.33% / branches 34.76% / functions 37.6% / lines 46.63%
     *
     * Earlier baseline 2026-05-12 (post useWithdrawFlow.ts → 100/100/100/100):
     *   statements 45.69% / branches 34.48% / functions 35.32% / lines 45.92%
     *
     * Threshold strategy: baseline - 2pp tolerance. Lower than worker because
     * frontend has more UI-only surface (icons, animations, layout shells)
     * that are inherently low-test-density, plus all the e2e flows that
     * Playwright covers but don't show up here. The grow path to GATE-A 80%
     * lines is documented in TDD-ROADMAP Phase 3.
     *
     * The PR that bumps the floor must update both numbers AND baseline date.
     * Crossing DOWNWARD fails CI (the regression you want to catch); crossing
     * UPWARD is the natural state — tighten via dedicated PR.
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
        // Composition root: WagmiProvider + TantoProvider + WalletContext bridge.
        // 90% of the file is config wiring to third-party providers (wagmi v2 +
        // @sky-mavis/tanto-widget). Testing the remaining 10% (Tanto fallback
        // connector path) requires mocking wagmi + tanto + WalletContext — that
        // is testing-for-coverage, rejected per senior filter. Real coverage of
        // this component lives in Playwright integration tests (chain 31337
        // injected window.ethereum path) which run outside vitest.
        'src/wallet/providers/Web3Provider.tsx',
      ],
      thresholds: {
        statements: 44,
        branches: 33,
        functions: 36,
        lines: 45,
      },
    },
  },
});
