import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: '.',
  test: {
    globals: true,
    environment: 'node',
    include: ['__tests__/**/*.test.ts'],
    coverage: {
      include: ['lib/**', 'hooks/**', 'types.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});