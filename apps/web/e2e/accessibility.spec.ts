import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Accessibility — landing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('landing page has no WCAG violations', async ({ page }) => {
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