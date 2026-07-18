// Live-chain Playwright config — standalone (NOT extended via `mergeConfig`).
// Playwright `mergeConfig` replaces array fields (`projects`, `reporter`)
// entirely rather than merging, so extending would force re-declaring them
// here anyway. Standalone is operationally clearer for live runs.
//
// USAGE: `E2E_LIVE_CHAIN=true pnpm exec playwright test --config playwright.live.config.ts`
// The `webServer.env` block below sets E2E_LIVE_CHAIN for the Next.js DEV SERVER
// process, but the test-runner process reads `process.env.E2E_LIVE_CHAIN` for the
// per-test `test.skip(!LIVE_CHAIN, ...)` gate (line 28 of pong-duel.spec.ts).
// The operator MUST export the variable in the shell — this config alone does
// not unlock the live tests.
import { defineConfig, devices } from '@playwright/test';
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';
export default defineConfig({
    testDir: './e2e',
    fullyParallel: false,
    // Live-chain runs touch real Saigon contracts (USDC, gas, on-chain state) —
    // `.only` in committed code would silently skip safety tests. Harden to
    // `true` regardless of CI flag, stricter than the default mock config.
    forbidOnly: true,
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
//# sourceMappingURL=playwright.live.config.js.map