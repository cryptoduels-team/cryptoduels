import path from 'node:path';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';
export default defineConfig({
    plugins: [react(), tsconfigPaths()],
    resolve: {
        alias: {
            // Single source of truth for motion/react mocking. See the mock file
            // for the design contract and which symbols are stubbed.
            // motion v12 = rebrand of framer-motion (zero React API breaking changes).
            'motion/react': path.resolve(__dirname, 'src/test/__mocks__/motion.tsx'),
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
         * Vigent baseline: 2026-05-14 (PR feature/query-infra-coverage)
         *   statements 93.90% / branches 89.42% / functions 93.59% / lines 95.09%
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
                '**/*-test-harness.{ts,tsx}',
                '**/types.ts',
                'src/test/**',
                'src/**/*.d.ts',
            ],
            thresholds: {
                statements: 91.9,
                branches: 87.42,
                functions: 91.59,
                lines: 93.09,
            },
        },
    },
});
//# sourceMappingURL=vitest.config.js.map