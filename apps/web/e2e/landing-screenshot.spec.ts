import { expect, test } from '@playwright/test';

// Visual smoke: one-shot screenshot of the landing page (desktop viewport).
// First run locally: run `pnpm test:e2e -- -u` to accept the baseline.
// After baseline exists, subsequent runs compare against it (deterministic
// because the project config sets `animations: 'disabled'`).
// CI always compares — no baseline means CI will fail the first time,
// which is the desired signal: baseline must be committed.

test('landing page renders without crash (desktop)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page).toHaveScreenshot('landing-desktop.png', {
    maxDiffPixels: 300,
  });
});
