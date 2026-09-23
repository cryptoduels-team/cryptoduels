import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // What starves the browser is workers per available core, not the worker count.
  // Locally this was unbounded, which on a 14-core box spawned 14 workers; the local
  // cap of 2 exists so a local run stays representative. On CI that cap is the problem:
  // the runner has 2 vCPUs and `ubuntu-latest` hosts the two browsers, the Next server
  // and the build on them. These specs drive real-time game loops and two-step
  // confirmations, so at that level of contention interactions time out even though the
  // app is fine. Measured 2026-09-15: nightly 34953840187 and dispatch 35022270024 both
  // failed 2 of 126 with a DIFFERENT pair each time (duel-skill:106 + pong-duel:77, then
  // duel-skill:106 + landing:30). A moving failing set is contention, not a defect.
  // One worker in CI removes the starvation; pass --workers=N when you want speed.
  workers: process.env.CI ? 1 : 2,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['github']]
    : [['html', { open: 'on-failure' }]],

  expect: {
    // Deterministic visual tests: disable CSS animations and transitions so
    // toHaveScreenshot() snapshots are pixel-stable across runs (gsap-core
    // anti-pattern: animating elements produce non-diffable frames).
    toHaveScreenshot: { animations: 'disabled' },
  },
  use: {
    baseURL: 'http://localhost:3000',
    // The cookie banner (src/shared/ui/CookieConsent.tsx) is a fixed overlay pinned
    // to the bottom of the viewport at z-40. It intercepts pointer events for any
    // control near that edge, so clicks on the duel controls never land: Playwright
    // reports "element is visible, enabled and stable" and then "subtree intercepts
    // pointer events" until the 30s timeout, and in Pong the bot finishes the game
    // while the test waits. Seeding the same value the app writes on "Aceptar"
    // before any navigation means the banner never renders.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://localhost:3000',
          localStorage: [{ name: 'cookie-consent', value: 'accepted' }],
        },
      ],
    },
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    screenshot: 'only-on-failure',
    colorScheme: 'dark',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' },
      // Block PWA service workers in e2e — tests use NEXT_PUBLIC_MOCK_MODE
      // and do not need the Serwist SW. Blocking prevents SW from intercepting
      // page.route() calls (e2e-testing-patterns/config/service-workers-block).
    },
    {
      name: 'mobile',
      use: { ...devices['iPhone 14'] },
    },
  ],

  webServer: {
    // CI serves a production build (.github/workflows/e2e.yml builds first). Running
    // `next dev` over a production `.next` makes PostCSS fail on the generated CSS
    // and every page answers 500, which looks like seven unrelated test failures.
    // Locally, dev keeps iteration instant — but never `pnpm build` before `test:e2e`.
    // CI builds first (.github/workflows/e2e.yml) and serves that build. Locally
    // `next dev` is the default because it recompiles per change, which is what keeps
    // iteration fast; set PLAYWRIGHT_PROD=1 to serve a production build and measure
    // what CI measures. Never mix the two: `next dev` over a production `.next` fails
    // on its generated CSS and every page answers 500.
    command: process.env.CI || process.env.PLAYWRIGHT_PROD ? 'pnpm run start' : 'pnpm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
      NEXT_PUBLIC_E2E: 'true',
    },
  },
});
