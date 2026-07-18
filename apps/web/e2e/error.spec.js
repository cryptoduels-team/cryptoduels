import { expect, test } from '@playwright/test';
test.describe('404 page', () => {
    test('navigating to nonexistent page shows 404', async ({ page }) => {
        await page.goto('/nonexistent-page');
        await expect(page.getByText('404')).toBeVisible();
        await expect(page.getByRole('heading', { name: /Página no encontrada/i })).toBeVisible();
    });
    test('404 page has "Volver al inicio" link that navigates home', async ({ page }) => {
        await page.goto('/nonexistent-page');
        const backLink = page.getByRole('link', { name: /Volver al inicio/i });
        await expect(backLink).toBeVisible();
        await backLink.click();
        await page.waitForURL('/');
    });
});
test.describe('Route guards', () => {
    test('/matchmaking without tier param redirects to /lobby', async ({ page }) => {
        await page.goto('/matchmaking');
        // MatchmakingContent calls router.replace('/lobby') when tierId is null
        await page.waitForURL('**/lobby', { timeout: 10_000 });
        expect(page.url()).toContain('/lobby');
    });
    test('/duel without params redirects to /lobby', async ({ page }) => {
        await page.goto('/duel');
        // DuelContent calls router.replace('/lobby') when gameId or tierId is null
        await page.waitForURL('**/lobby', { timeout: 10_000 });
        expect(page.url()).toContain('/lobby');
    });
    test('/matchmaking with invalid tier redirects to /lobby', async ({ page }) => {
        await page.goto('/matchmaking?tier=invalid');
        await page.waitForURL('**/lobby', { timeout: 10_000 });
        expect(page.url()).toContain('/lobby');
    });
    test('/duel with partial params redirects to /lobby', async ({ page }) => {
        // Has game but no tier
        await page.goto('/duel?game=0');
        await page.waitForURL('**/lobby', { timeout: 10_000 });
        expect(page.url()).toContain('/lobby');
    });
});
//# sourceMappingURL=error.spec.js.map