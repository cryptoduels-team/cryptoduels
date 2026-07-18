import { expect, test } from '@playwright/test';
test.describe('Landing page', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });
    test('loads with correct title and metadata', async ({ page }) => {
        await expect(page).toHaveTitle(/CryptoDuels/);
        // Verify lang attribute is Spanish
        const lang = await page.locator('html').getAttribute('lang');
        expect(lang).toBe('es');
    });
    test('hero section is visible with CTA', async ({ page }) => {
        const hero = page
            .locator('section')
            .filter({ has: page.getByRole('heading', { name: /Duelos por USDC/i }) });
        await expect(hero).toBeVisible();
        // Main headline parts
        await expect(page.getByText('Duelos por USDC.')).toBeVisible();
        await expect(page.getByText('Gana al instante.')).toBeVisible();
        // CTA button
        const cta = page.getByRole('link', { name: /Empezar a jugar/i });
        await expect(cta).toBeVisible();
    });
    test('hero CTA navigates to /lobby', async ({ page }) => {
        const cta = page.getByRole('link', { name: /Empezar a jugar/i });
        await cta.click();
        await page.waitForURL('**/lobby');
        expect(page.url()).toContain('/lobby');
    });
    test('games section shows all game types', async ({ page }) => {
        const gamesSection = page.locator('#juegos');
        // Scroll to games section to trigger GSAP ScrollReveal animations
        await gamesSection.scrollIntoViewIfNeeded();
        // Section heading
        await expect(page.getByRole('heading', { name: /qué puedo jugar/i })).toBeVisible();
        // Three game cards (h3 headings inside GamesSection) — wait for GSAP to reveal
        await expect(gamesSection.getByRole('heading', { name: 'Juegos rápidos' })).toBeVisible({
            timeout: 8000,
        });
        await expect(gamesSection.getByRole('heading', { name: 'Ajedrez' })).toBeVisible({
            timeout: 8000,
        });
        await expect(gamesSection.getByRole('heading', { name: 'Pong' })).toBeVisible({
            timeout: 8000,
        });
        // Mini-game badges inside the instant games card — use exact match to avoid
        // matching the description paragraph that also contains these game names
        await expect(gamesSection.getByText('Cara o cruz', { exact: true })).toBeVisible({
            timeout: 8000,
        });
        await expect(gamesSection.getByText('Dados', { exact: true })).toBeVisible({ timeout: 8000 });
        await expect(gamesSection.getByText('Mayor/menor', { exact: true })).toBeVisible({
            timeout: 8000,
        });
        // Coming soon badges — each "coming soon" card has both a badge span and a
        // duration text with "Próximamente" (2 cards × 2 occurrences = 4 total)
        const comingSoon = gamesSection.getByText('Próximamente');
        expect(await comingSoon.count()).toBe(4);
    });
    test('"Cómo funciona" section is visible with 4 steps', async ({ page }) => {
        const section = page.locator('#how-it-works');
        await expect(section).toBeVisible();
        await expect(page.getByRole('heading', { name: /Cómo empiezo a jugar/i })).toBeVisible();
        // Four steps — scoped to the how-it-works section to avoid nav/other matches
        await expect(section.getByText('Conectar', { exact: true })).toBeVisible();
        await expect(section.getByText('Depositar', { exact: true })).toBeVisible();
        await expect(section.getByText('Competir', { exact: true })).toBeVisible();
        await expect(section.getByText('Ganar', { exact: true })).toBeVisible();
        // Step descriptions
        await expect(section.getByText('Vincula tu billetera Ronin')).toBeVisible();
        await expect(section.getByText('Añade USDC a tu balance')).toBeVisible();
    });
    test('stats section shows demo numbers', async ({ page }) => {
        const stats = page.locator('section').filter({ has: page.getByText(/Duelos jugados/i) });
        await expect(stats).toBeVisible();
        await expect(page.getByText(/Duelos jugados/i)).toBeVisible();
        await expect(page.getByText(/Jugadores activos/i)).toBeVisible();
        await expect(page.getByText(/Premio acumulado/i)).toBeVisible();
    });
    test('CTA section shows final call to action', async ({ page }) => {
        await expect(page.getByRole('heading', { name: /Listo para competir/i })).toBeVisible();
        await expect(page.getByRole('link', { name: /Conectar Billetera/i })).toBeVisible();
    });
    test('footer is visible with links', async ({ page }) => {
        const footer = page.locator('footer');
        await expect(footer).toBeVisible();
        // Footer has "CryptoDuels" brand and "© 2026 CryptoDuels" — use first()
        await expect(footer.getByText('CryptoDuels').first()).toBeVisible();
        await expect(footer.getByText(/2026/)).toBeVisible();
        // Navigation links in footer
        await expect(footer.getByRole('link', { name: 'Juegos' })).toBeVisible();
        await expect(footer.getByRole('link', { name: 'Documentación' })).toBeVisible();
        await expect(footer.getByRole('link', { name: 'GitHub' })).toBeVisible();
        await expect(footer.getByRole('link', { name: /Twitter/i })).toBeVisible();
    });
    test('scroll animations reveal elements on scroll', async ({ page }) => {
        // Games section cards have .game-card-item class, animated by ScrollReveal (GSAP).
        // Scroll down to trigger them.
        const gamesSection = page.locator('#juegos');
        // Scroll the games section into view
        await gamesSection.scrollIntoViewIfNeeded();
        // After scrolling, the game cards should become visible (animation completes)
        // Use a generous timeout since GSAP ScrollTrigger may need time to fire in headless
        await expect(gamesSection.getByRole('heading', { name: 'Juegos rápidos' })).toBeVisible({
            timeout: 8000,
        });
        // Scroll to "How it works" section
        const howSection = page.locator('#how-it-works');
        await howSection.scrollIntoViewIfNeeded();
        // "Competir" step — scoped to avoid duplicate matches
        await expect(howSection.getByText('Competir', { exact: true })).toBeVisible({ timeout: 8000 });
    });
    test('landing nav logo links to home', async ({ page }) => {
        const logo = page.getByRole('link', { name: 'CryptoDuels' }).first();
        await expect(logo).toBeVisible();
        await expect(logo).toHaveAttribute('href', '/');
    });
    test('landing nav shows Lobby link', async ({ page }) => {
        const nav = page.getByRole('navigation', { name: /Navegación principal/i });
        await expect(nav).toBeVisible();
        const lobbyLink = nav.getByRole('link', { name: 'Lobby' });
        await expect(lobbyLink).toBeVisible();
        await lobbyLink.click();
        await page.waitForURL('**/lobby');
    });
    test('landing nav "Cómo funciona" button scrolls to section', async ({ page }) => {
        // The hero has a "Cómo funciona" scroll button
        const scrollBtn = page.getByRole('button', { name: /Cómo funciona/i });
        await expect(scrollBtn).toBeVisible();
        await scrollBtn.click();
        // The "how it works" section should be in view after scroll
        const howSection = page.locator('#how-it-works');
        await expect(howSection).toBeInViewport({ timeout: 3000 });
    });
});
//# sourceMappingURL=landing.spec.js.map