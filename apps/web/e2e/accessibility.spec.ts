import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * TanStack Query devtools are dev-only UI, not part of the audited product
 * surface. react-scan and Agentation are already gated off for E2E runs via
 * NEXT_PUBLIC_E2E (see apps/web/app/layout.tsx), so only the query devtools
 * container needs explicit removal here.
 */
async function stripDevTooling(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelectorAll('.tsqd-parent-container').forEach((el) => {
      el.remove();
    });
  });
}

test.describe('Accessibility — landing', () => {
  test.beforeEach(async ({ page }) => {
    // GSAP/Framer entrance tweens freeze mid-flight mid-scan; the reduced-motion
    // path renders the settled state (HeroReveal already honors it).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
  });

  test('landing page has no WCAG violations', async ({ page }) => {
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

test.describe('Accessibility — lobby', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/lobby');
  });

  test('lobby page has no WCAG violations', async ({ page }) => {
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
