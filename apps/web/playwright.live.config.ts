import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['html', { open: 'on-failure' }]],

  use: {
    baseURL: BASE_URL,
    trace: 'on',
    screenshot: 'on',
    colorScheme: 'dark',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    actionTimeout: 60_000,
    navigationTimeout: 60_000,
  },

  expect: {
    timeout: 30_000,
  },

  projects: [
    {
      name: 'chromium-live',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: 'pnpm run dev',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'false',
      E2E_LIVE_CHAIN: 'true',
    },
  },
});
