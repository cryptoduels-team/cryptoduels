import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Dev tooling (Agentation feedback widget, TanStack Query devtools) is not part
 * of the audited product surface. Agentation mounts lazily and lives in shadow
 * DOM, so we wait for it and remove it (traversing shadow roots) to keep the
 * scan deterministic and scoped to the product.
 */
async function stripDevTooling(page: import('@playwright/test').Page): Promise<void> {
  await page
    .waitForFunction(() => document.querySelector('a[href*="agentation.com"]') !== null, undefined, { timeout: 5000 })
    .catch(() => null);

  await page.evaluate(() => {
    const findLinks = (root: Document | ShadowRoot): Element[] => {
      const found: Element[] = Array.from(root.querySelectorAll('a[href*="agentation.com"]'));
      for (const el of root.querySelectorAll('*')) {
        const shadow = (el as HTMLElement).shadowRoot;
        if (shadow) found.push(...findLinks(shadow));
      }
      return found;
    };
    const topOf = (el: Element): Element => {
      let current: Element = el;
      for (;;) {
        const parent = current.parentElement ?? (current.getRootNode() as ShadowRoot).host ?? null;
        if (!parent || parent === document.body || parent === document.documentElement) return current;
        current = parent;
      }
    };
    const roots = new Set<Element>();
    for (const link of findLinks(document)) roots.add(topOf(link));
    roots.forEach((root) => root.remove());
    document.querySelectorAll('.tsqd-parent-container').forEach((el) => el.remove());
  });
}

test.describe('Accessibility — landing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('landing page has no WCAG violations', async ({ page }) => {
    await stripDevTooling(page);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const violations = results.violations.map(v => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.map(n => n.html),
    }));

    expect(violations, JSON.stringify(violations, null, 2)).toHaveLength(0);
  });
});

test.describe('Accessibility — lobby', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/lobby');
  });

  test('lobby page has no WCAG violations', async ({ page }) => {
    await stripDevTooling(page);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const violations = results.violations.map(v => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.map(n => n.html),
    }));

    expect(violations, JSON.stringify(violations, null, 2)).toHaveLength(0);
  });
});