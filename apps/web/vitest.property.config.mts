import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Property-based suite for the web app.
 *
 * These files were excluded from `vitest.config.mts` but nothing ran them: the
 * property-tests workflow filters to worker and shared, and apps/web had no
 * `test:property` script. 16 files with 61 assertions had never executed — and
 * three of them were already wrong.
 *
 * The config mirrors the main one so a property test sees the same environment,
 * aliases and deployment constants as a normal test. Diverging here would make
 * the suite prove something other than production behaviour.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      'motion/react': path.resolve(import.meta.dirname, 'src/test/__mocks__/motion.tsx'),
    },
  },
  test: {
    clearMocks: false,
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.property.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.wire.test.ts'],
    css: false,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
      NEXT_PUBLIC_CHAIN_ID: '202601',
      NEXT_PUBLIC_USDC_ADDRESS: '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77',
      NEXT_PUBLIC_VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
    },
  },
});
