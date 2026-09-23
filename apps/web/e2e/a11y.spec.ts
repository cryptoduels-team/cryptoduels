import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { stripDevTooling } from './helpers';

/**
 * Accessibility scan of the landing page.
 *
 * Complements routes.spec.ts which scans 5 static routes. The landing page is
 * the primary marketing surface (GSAP animations, scroll-snap hero, interactive
 * game cards) and needs explicit a11y coverage.
 *
 * Follows qa-visual/config/axe-core: uses @axe-core/playwright instead of the
 * removed page.accessibility API (removed in Playwright v1.57).
 *
 * Uses reducedMotion to freeze GSAP ScrollTrigger animations before scanning,
 * following qa-visual/config/reduced-motion.
 */

test('landing page has zero critical or serious WCAG violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  await stripDevTooling(page);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  // Assert zero CRITICAL and zero SERIOUS violations.
  // Minor/moderate issues are acknowledged (e.g. contrast on decorative icons)
  // but do not block the gate — this test enforces the severity floor.
  const criticalOrSerious = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );

  expect(
    criticalOrSerious,
    `Found ${criticalOrSerious.length} critical/serious violations:\n` +
      JSON.stringify(
        criticalOrSerious.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
          nodes: v.nodes.map((n) => ({ html: n.html, target: n.target })),
        })),
        null,
        2,
      ),
  ).toHaveLength(0);
});
