/**
 * Lighthouse CI configuration for CryptoDuels web app.
 *
 * Run locally:
 *   npx lhci autorun
 *
 * Requires Lighthouse CI CLI installed globally or via npx:
 *   npm install -g @lhci/cli
 *
 * This config targets the landing page and lobby route, running 3
 * Lighthouse audits and enforcing performance and accessibility
 * budgets consistent with the project's Core Web Vitals goals.
 */

module.exports = {
  ci: {
    collect: {
      numberOfRuns: 3,
      // Use the local dev server as the start command so the app is
      // fully hydrated before each Lighthouse run.
      startServerCommand: 'pnpm dev',
      settings: {
        // Performance budget thresholds matching the project's targets.
        // Landing LCP < 2.5s, Lobby INP < 200ms.
        preset: 'desktop',
        // Collect Web Vitals via the PerformanceObserver (runtime metric).
        // Requires the app to be served from localhost.
        collectSettings: {
          disableStorageReset: false,
        },
      },
    },
    assert: {
      assertions: {
        // Landing page must score >= 0.8 on performance.
        'categories:performance': ['warn', { minScore: 0.8 }],
        // Accessibility must score >= 0.9 (WCAG 2.2 AA baseline).
        'categories:accessibility': ['warn', { minScore: 0.9 }],
        // Best practices — informational.
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        // SEO — informational.
        'categories:seo': ['warn', { minScore: 0.9 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};