import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for INTEGRATION E2E — F2-P0 of TDD-ROADMAP.
 *
 * Differs from `playwright.config.ts`:
 * - Tests run against a REAL local stack: hardhat node + deployed contracts +
 *   worker + frontend. NO `NEXT_PUBLIC_MOCK_MODE` — the UI hits chain.
 * - `globalSetup` orchestrates chain bootstrap (start hardhat node, deploy
 *   vault + resolver + MockVRF + MockUSDC, spawn VRF bot, write addresses
 *   into `.env.integration`).
 * - `webServer: [worker, frontend]` — both long-running services.
 * - `globalTeardown` kills the children.
 *
 * Run: `pnpm test:e2e:integration`
 */
export default defineConfig({
  testDir: './e2e-integration',
  testMatch: '**/*.integration.spec.ts',
  fullyParallel: false, // Single shared chain — parallel tests would race on nonces
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1, // Single worker — chain state is shared
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['github']]
    : [['list'], ['html', { open: 'on-failure' }]],

  globalSetup: require.resolve('../../scripts/e2e-integration/global-setup.ts'),
  globalTeardown: require.resolve('../../scripts/e2e-integration/global-teardown.ts'),

  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-all-retries', // Stack failures need full trace, not just on-first-retry
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    colorScheme: 'dark',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    serviceWorkers: 'block', // Serwist precaches break first WS connection (anti-flaky)
  },

  projects: [
    {
      name: 'integration-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  // Only the frontend lives in webServer. The worker is spawned by
  // globalSetup AFTER the chain stack is up — putting it here would
  // deadlock (worker depends on `.env.integration` which globalSetup
  // writes, but Playwright runs globalSetup with webServers in parallel
  // and a worker dependent on globalSetup output cannot ready first).
  // 180s timeout: Next.js + Turbopack cold start can exceed 90s on first run.
  webServer: {
    // Wrapper that explicitly sets NEXT_PUBLIC_* env BEFORE spawning next
    // dev — required because apps/web/.env.local can shadow these values
    // when set only via Playwright's webServer.env in some Next.js flows.
    command: 'node ../../scripts/e2e-integration/start-frontend.mjs',
    url: 'http://localhost:3000',
    reuseExistingServer: false, // Always fresh — env vars must apply
    timeout: 180_000,
  },

  // Lifecycle test legitimately takes 30-60s (VRF + tx confirmations)
  timeout: 90_000,
  expect: { timeout: 15_000 },
});
