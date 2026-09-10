import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'forks',
    environment: 'node',
    globals: false,
    include: ['src/**/*.property.test.ts', 'tests/**/*.property.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.wire.test.ts'],
  },
});
