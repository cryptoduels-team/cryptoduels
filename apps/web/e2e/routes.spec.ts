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
  test(`Indexable — ${path} is crawlable`, async ({ page }) => {
    await page.goto(path);

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    // A missing tag would also mean the page is not claiming "index", so assert
    // presence instead of letting a null read pass as a clean result.
    expect(robots).not.toBeNull();
    expect(robots).toContain('index');
    expect(robots).not.toContain('noindex');
  });
}

/**
 * Each wallet-gated route group carries its own copy of the layout metadata, so
 * both need a negative control: one passing says nothing about the other's layout.
 */
for (const path of ['/lobby', '/duel']) {
  test(`Indexable — ${path} is wallet-gated and stays noindexed`, async ({ page }) => {
    await page.goto(path);

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).not.toBeNull();
    expect(robots).toContain('noindex');
  });
}
