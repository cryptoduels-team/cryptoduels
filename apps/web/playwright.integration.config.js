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
    // globalSetup AFTER webServer is ready (Playwright's strict order).
    // 300s timeout breakdown:
    //   - prepare-stack (hardhat spawn + deploy + env write): 15-30s
    //   - next build (production bundle, avoids dev StrictMode disconnect cycle
    //     per engram-#1102): 60-120s cold, ~17s warm
    //   - next start (production server boot): 2-5s
    //   Total typical 80-155s; 300s leaves headroom for cold Windows boots.
    webServer: {
        // Wrapper that runs prepare-stack (deploy) + next build + next start.
        // Production build is required because `next dev` triggers the wagmi
        // disconnect cycle that blocks the connect handshake in the integration
        // browser (engram-#1102 + tech-debt/integration-connect-handshake).
        command: 'node ../../scripts/e2e-integration/start-frontend.mjs',
        url: 'http://localhost:3000',
        reuseExistingServer: false, // Always fresh — env vars must apply
        timeout: 300_000,
    },
    // Lifecycle test legitimately takes 30-60s (VRF + tx confirmations)
    timeout: 90_000,
    expect: { timeout: 15_000 },
});
//# sourceMappingURL=playwright.integration.config.js.map