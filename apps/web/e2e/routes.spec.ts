import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { stripDevTooling } from './helpers';

/**
 * Route coverage for the static routes the suite did not visit.
 *
 * `/`, `/lobby`, `/history`, `/duel`, `/matchmaking`, `/toast-demo` and the three
 * `/wallet` routes already have their own specs. These five had none, so a page
 * that failed to render — or silently fell back to the root metadata — went
 * unnoticed.
 *
 * Two independent properties are asserted per route:
 *
 *   1. The h1 the route itself renders. An error boundary does not render it.
 *   2. The document title from the route's `metadata` export. This is the part
 *      nothing else in the suite checked, and it is what a visitor and a crawler
 *      actually see.
 *
 * The axe scan runs here too, which extends the audited surface from 2 routes to
 * 7 using the same tag set and the same devtools strip as accessibility.spec.ts.
 */

const ROUTES = [
  { path: '/games', heading: 'Juegos', title: /Juegos/ },
  { path: '/practica', heading: 'Modo práctica', title: /Modo práctica/ },
  {
    path: '/accesibilidad',
    heading: 'Declaración de accesibilidad',
    title: /Declaración de accesibilidad/,
  },
  { path: '/privacy', heading: 'Política de privacidad', title: /Política de privacidad/ },
  { path: '/terms', heading: 'Términos de servicio', title: /Términos de servicio/ },
] as const;

for (const route of ROUTES) {
  test.describe(`Route — ${route.path}`, () => {
    test.beforeEach(async ({ page }) => {
      // Entrance tweens freeze mid-flight mid-scan; reduced motion renders the
      // settled state, same convention as accessibility.spec.ts.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(route.path);
    });

    test('renders its own heading, metadata title and no error boundary', async ({ page }) => {
      await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
      await expect(page).toHaveTitle(route.title);
      await expect(page.getByText(/Algo salió mal/i)).toHaveCount(0);
    });

    test('has no WCAG violations', async ({ page }) => {
      await stripDevTooling(page);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();

      const violations = results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => n.html),
      }));

      expect(violations, JSON.stringify(violations, null, 2)).toHaveLength(0);
    });
  });
}

/**
 * `/games` and `/practica` render for visitors without a wallet, so they override
 * the `noindex` their `(app)` route group applies to everything else. Asserted in
 * the browser because the rendered `<meta name="robots">` is what a crawler reads;
 * a metadata object can be right while the inherited tag still wins.
 */
for (const path of ['/games', '/practica']) {
  test(`Indexable — ${path} is crawlable, not noindexed`, async ({ page }) => {
    await page.goto(path);

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots ?? '').not.toContain('noindex');
  });
}

test('Indexable — a wallet-gated route still ships noindex', async ({ page }) => {
  await page.goto('/lobby');

  const robots = await page.locator('meta[name="robots"]').getAttribute('content');
  expect(robots ?? '').toContain('noindex');
});

// `/duel` inherits from a different layout group than `/lobby`, so the negative
// control has to run against both or a regression in one of them goes unseen.
test('Indexable — the other wallet-gated route group also ships noindex', async ({ page }) => {
  await page.goto('/duel');

  const robots = await page.locator('meta[name="robots"]').getAttribute('content');
  expect(robots ?? '').toContain('noindex');
});
