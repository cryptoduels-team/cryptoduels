import { defineConfig, devices } from '@playwright/test';
/**
 * Playwright config for INTEGRATION E2E — F2-P0 Saigon variant.
 *
 * Differs from `playwright.integration.config.ts` (hardhat local) in:
 *   - testMatch targets `*.saigon.integration.spec.ts` (paralleled specs
 *     instead of toggle inside the same files — design decision per engram
 *     `sdd/saigon-f2-p0-variant/phase-a`).
 *   - globalSetup reads addresses from `contracts/deployments/saigon/`
 *     instead of spawning hardhat + deploying.
 *   - Timeouts widened for real VRF (~30s typical, ~60s under congestion)
 *     and chain finality (~150ms × multiple confirmations).
 *   - Single retry permitted in CI (the local config has zero) — Saigon
 *     transient RPC blips are real and recoverable.
 *
 * @scope Phase A — webServer runs the frontend (no worker yet). Phase B will
 *   extend globalSetup to spawn worker + wallet bridges against Saigon RPC.
 *
 * Run: `pnpm test:e2e:integration:saigon`
 */
export default defineConfig({
    testDir: './e2e-integration',
    testMatch: '**/*.saigon.integration.spec.ts',
    fullyParallel: false, // Saigon RPC has rate limits; serialise to avoid 429s
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    workers: 1, // Single worker — chain state is shared and RPC is rate-limited
    reporter: process.env.CI
        ? [['html', { open: 'never' }], ['github']]
        : [['list'], ['html', { open: 'on-failure' }]],
    globalSetup: require.resolve('../../scripts/e2e-integration/global-setup.saigon.ts'),
    globalTeardown: require.resolve('../../scripts/e2e-integration/global-teardown.ts'),
    use: {
        baseURL: 'http://localhost:3000',
        trace: 'on-all-retries',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
        colorScheme: 'dark',
        locale: 'es-ES',
        timezoneId: 'Europe/Madrid',
        serviceWorkers: 'block',
    },
    projects: [
        {
            name: 'saigon-chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    webServer: {
        // Wrapper that builds the production bundle (avoids dev-mode wagmi
        // disconnect cycle per engram-#1102) and serves with `next start`.
        // See start-frontend.saigon.mjs for env wiring.
        command: 'node ../../scripts/e2e-integration/start-frontend.saigon.mjs',
        url: 'http://localhost:3000',
        reuseExistingServer: false,
        timeout: 300_000,
    },
    // VRF callbacks on Saigon take ~30s typical, ~60s under congestion.
    // Spec-level timeout 300s covers the longest realistic lifecycle test
    // (deposit + createDuel + VRF + resolve + withdraw with full finality).
    timeout: 300_000,
    expect: { timeout: 60_000 },
});
//# sourceMappingURL=playwright.integration.saigon.config.js.map