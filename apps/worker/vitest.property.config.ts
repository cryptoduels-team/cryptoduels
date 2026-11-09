import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Vitest 5 defaults clearMocks to true, which wipes module-load mock calls
    // (production-leak guard tests assert calls made at import time).
    clearMocks: false,
    passWithNoTests: false, // a collection finding zero tests must fail the gate, not report PASS
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.property.test.ts', 'tests/**/*.property.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.wire.test.ts'],
  },
});
