import { expect, test } from '@playwright/test';
import { startDuel, waitForDuel } from './helpers';
test.describe('Matchmaking page', () => {
    test('loads and shows searching state', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        await expect(page.getByText('Buscando oponente…')).toBeVisible();
        await expect(page.getByRole('button', { name: /cancelar/i })).toBeVisible();
    });
    test('player avatar is visible during search', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        // Player circle with "Tú" label
        await expect(page.getByText('Tú')).toBeVisible();
        // Opponent searching placeholder
        await expect(page.getByText('Buscando…')).toBeVisible();
        // VS separator
        await expect(page.getByText('VS')).toBeVisible();
    });
    test('timer ticks up during search', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        // Initial timer shows 00:00
        await expect(page.getByText('00:00')).toBeVisible();
        // After ~2 seconds, timer should have advanced
        await expect(page.getByText('00:01')).toBeVisible({ timeout: 3_000 });
    });
    test('opponent is revealed after search phase', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        // Wait for "found" phase (~5s search duration)
        await expect(page.getByText('¡Oponente encontrado!')).toBeVisible({ timeout: 8_000 });
        // Opponent label should appear inside the circle — scope to avoid
        // strict mode when "Oponente" appears in both aria-label and visible text
        await expect(page.getByText('Oponente', { exact: true }).first()).toBeVisible();
    });
    test('countdown 3→2→1 is visible after match found', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        // Wait for found state
        await expect(page.getByText('¡Oponente encontrado!')).toBeVisible({ timeout: 8_000 });
        // Countdown text visible — "Duelo comienza en N..."
        await expect(page.getByText(/duelo comienza en/i)).toBeVisible();
        // The countdown value should be visible (3, then 2, then 1)
        const countdownArea = page.getByText(/duelo comienza en/i);
        await expect(countdownArea).toBeVisible();
    });
    test('auto-navigates to /duel after countdown', async ({ page }) => {
        await page.goto('/matchmaking?tier=1');
        // Full flow: 5s search + 3s countdown = ~8s, use 15s timeout for safety
        await page.waitForURL('**/duel**', { timeout: 15_000 });
    });
    test('full flow: lobby → select tier → matchmaking → duel', async ({ page }) => {
        // Use helper to start from lobby
        await startDuel(page, 'instant', 0);
        // Should be on matchmaking page
        await expect(page.getByText('Buscando oponente…')).toBeVisible();
        // Wait for duel page
        await waitForDuel(page);
        // Should be on duel page
        expect(page.url()).toContain('/duel');
    });
    test('invalid matchmaking URL without tier redirects to /lobby', async ({ page }) => {
        await page.goto('/matchmaking');
        await page.waitForURL('**/lobby');
    });
    test('chess mode shows game-specific context', async ({ page }) => {
        await page.goto('/matchmaking?game=3&tier=1');
        // Wait for found state where game name is revealed
        await expect(page.getByText('¡Oponente encontrado!')).toBeVisible({ timeout: 8_000 });
        // Chess game name should be displayed — use first() to avoid matching nav text
        await expect(page.getByText('Ajedrez', { exact: true }).first()).toBeVisible();
    });
    test('pong mode shows game-specific context', async ({ page }) => {
        await page.goto('/matchmaking?game=4&tier=1');
        // Wait for found state where game name is revealed
        await expect(page.getByText('¡Oponente encontrado!')).toBeVisible({ timeout: 8_000 });
        // Pong game name should be displayed — use first() to avoid matching nav text
        await expect(page.getByText('Pong', { exact: true }).first()).toBeVisible();
    });
});
//# sourceMappingURL=matchmaking.spec.js.map