import { expect, test } from '@playwright/test';
test.describe('Floating nav on /lobby', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/lobby');
    });
    test('floating nav is visible', async ({ page }) => {
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        await expect(nav).toBeVisible();
    });
    test('shows "Conectar Billetera" button when disconnected', async ({ page }) => {
        const connectBtn = page.getByRole('button', { name: /Conectar Billetera/i });
        await expect(connectBtn).toBeVisible();
    });
    test('connect button opens modal and mock wallet connects', async ({ page }) => {
        // Click connect in nav
        const connectBtn = page.getByRole('button', { name: /Conectar Billetera/i });
        await connectBtn.click();
        // Modal should appear with title
        await expect(page.getByRole('heading', { name: /Conectar Billetera/i })).toBeVisible();
        await expect(page.getByText('Elige cómo conectarte')).toBeVisible();
        // Click Ronin Wallet option to connect
        await page.getByText('Ronin Wallet').click();
        // Wait for mock connection (1.5s delay) — address should appear in nav
        await expect(page.getByText(/0x7a3F/i)).toBeVisible({ timeout: 5000 });
    });
    test('after connecting, shows balance in nav', async ({ page }) => {
        // Connect first
        await page.getByRole('button', { name: /Conectar Billetera/i }).click();
        await page.getByText('Ronin Wallet').click();
        await expect(page.getByText(/0x7a3F/i)).toBeVisible({ timeout: 5000 });
        // Balance should show 250.00 USDC in the nav balance pill
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        await expect(nav.getByText('250.00')).toBeVisible();
        await expect(nav.getByText('USDC')).toBeVisible();
    });
    test('nav links work: Lobby, Historial, Billetera', async ({ page }) => {
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        // Lobby link is active (current page)
        const lobbyLink = nav.getByRole('link', { name: 'Lobby' });
        await expect(lobbyLink).toBeVisible();
        await expect(lobbyLink).toHaveAttribute('aria-current', 'page');
        // Navigate to Historial
        const historyLink = nav.getByRole('link', { name: 'Historial' });
        await expect(historyLink).toBeVisible();
        await historyLink.click();
        await page.waitForURL('**/history');
        // Navigate to Billetera
        const walletLink = page
            .getByRole('navigation', { name: /Navegación principal/i })
            .getByRole('link', { name: 'Billetera' });
        await expect(walletLink).toBeVisible();
        await walletLink.click();
        await page.waitForURL('**/wallet');
    });
    test('logo navigates back to landing', async ({ page }) => {
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        const logo = nav.getByRole('link', { name: 'CryptoDuels' });
        await expect(logo).toBeVisible();
        await logo.click();
        await page.waitForURL('/');
    });
});
test.describe('Floating nav on mobile viewport', () => {
    // The mobile project in playwright.config uses iPhone 14 viewport.
    // On mobile, the nav renders the same links (no hamburger).
    test('nav links are accessible on mobile', async ({ page }) => {
        await page.goto('/lobby');
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        await expect(nav).toBeVisible();
        // All nav links should still be present
        await expect(nav.getByRole('link', { name: 'Lobby' })).toBeVisible();
        await expect(nav.getByRole('link', { name: 'Billetera' })).toBeVisible();
        await expect(nav.getByRole('link', { name: 'Historial' })).toBeVisible();
        // Connect button visible
        await expect(page.getByRole('button', { name: /Conectar Billetera/i })).toBeVisible();
    });
});
//# sourceMappingURL=navigation.spec.js.map