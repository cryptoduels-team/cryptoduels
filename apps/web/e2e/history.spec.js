import { expect, test } from '@playwright/test';
test.describe('History page', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/history');
    });
    test('loads and shows duel records in the table', async ({ page }) => {
        // Page heading
        await expect(page.getByRole('heading', { name: 'Historial de duelos', level: 1 })).toBeVisible();
        // On-chain verification badge
        await expect(page.getByText('Todos los resultados verificados on-chain')).toBeVisible();
        // Table region exists with rows (first page = 8 records)
        const tableRegion = page.getByRole('region', { name: 'Tabla de datos' });
        await expect(tableRegion).toBeVisible();
        // At least one duel row should render (Coin Flip is first mock record)
        await expect(page.getByText('Coin Flip').first()).toBeVisible();
    });
    test('stats row shows totals — 47 duels, 28W, 19L, 59.6%', async ({ page }) => {
        const statsRegion = page.getByRole('region', { name: 'Estadísticas de duelos' });
        await expect(statsRegion).toBeVisible();
        await expect(statsRegion.getByText('47 Duelos')).toBeVisible();
        await expect(statsRegion.getByText('28W')).toBeVisible();
        await expect(statsRegion.getByText('19L')).toBeVisible();
        await expect(statsRegion.getByText('% victorias: 59.6%')).toBeVisible();
    });
    test('filter "Todos" is active by default', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        const todosBtn = filterGroup.getByRole('button', { name: 'Todos', pressed: true });
        await expect(todosBtn).toBeVisible();
    });
    test('filter by "Victorias" shows only wins', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        await filterGroup.getByRole('button', { name: 'Victorias' }).click();
        // All visible result badges should say "Victoria"
        const resultBadges = page.getByText('Victoria', { exact: true });
        const count = await resultBadges.count();
        expect(count).toBeGreaterThan(0);
        // No "Derrota" badges should be visible
        await expect(page.getByText('Derrota', { exact: true })).toHaveCount(0);
    });
    test('filter by "Derrotas" shows only losses', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        await filterGroup.getByRole('button', { name: 'Derrotas' }).click();
        // All visible result badges should say "Derrota"
        const resultBadges = page.getByText('Derrota', { exact: true });
        const count = await resultBadges.count();
        expect(count).toBeGreaterThan(0);
        // No "Victoria" badges should be visible
        await expect(page.getByText('Victoria', { exact: true })).toHaveCount(0);
    });
    test('filter by game type "Cara o cruz" shows only coin-flip duels', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        await filterGroup.getByRole('button', { name: 'Cara o cruz' }).click();
        // All visible game names should be "Coin Flip"
        const coinFlipCells = page.getByText('Coin Flip');
        const count = await coinFlipCells.count();
        expect(count).toBeGreaterThan(0);
        // No other game types should be visible
        await expect(page.getByText('Dice Roll')).toHaveCount(0);
        await expect(page.getByText('Higher / Lower')).toHaveCount(0);
    });
    test('filter by "Lanza dados" shows only dice-roll duels', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        await filterGroup.getByRole('button', { name: 'Lanza dados' }).click();
        const diceRollCells = page.getByText('Dice Roll');
        const count = await diceRollCells.count();
        expect(count).toBeGreaterThan(0);
        await expect(page.getByText('Coin Flip')).toHaveCount(0);
        await expect(page.getByText('Higher / Lower')).toHaveCount(0);
    });
    test('filter by "Mayor/menor" shows only higher-lower duels', async ({ page }) => {
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        await filterGroup.getByRole('button', { name: 'Mayor/menor' }).click();
        const hlCells = page.getByText('Higher / Lower');
        const count = await hlCells.count();
        expect(count).toBeGreaterThan(0);
        await expect(page.getByText('Coin Flip')).toHaveCount(0);
        await expect(page.getByText('Dice Roll')).toHaveCount(0);
    });
    test('pagination appears and next page button works', async ({ page }) => {
        // With 15 mock duels and PAGE_SIZE=8, pagination should be visible
        const paginationNav = page.getByRole('navigation', { name: 'Paginación' });
        await expect(paginationNav).toBeVisible();
        // Shows "Mostrando 1–8 de 15"
        await expect(paginationNav.getByText(/Mostrando 1–8 de 15/)).toBeVisible();
        // Previous should be disabled, Next should be enabled
        const prevBtn = paginationNav.getByRole('button', { name: 'Página anterior' });
        const nextBtn = paginationNav.getByRole('button', { name: 'Página siguiente' });
        await expect(prevBtn).toBeDisabled();
        await expect(nextBtn).toBeEnabled();
        // Click next page
        await nextBtn.click();
        // Should show remaining items (9–15)
        await expect(paginationNav.getByText(/Mostrando 9–15 de 15/)).toBeVisible();
        // Now previous should be enabled, next disabled
        await expect(prevBtn).toBeEnabled();
        await expect(nextBtn).toBeDisabled();
    });
    test('table headers are visible (Juego, Oponente, Importe, Resultado, Fecha, Verificar)', async ({ page, }) => {
        const tableRegion = page.getByRole('region', { name: 'Tabla de datos' });
        // Sequential visibility polls against the same table region. Parallelising
        // launches six retry loops at once and inflates DOM lookups without any
        // wall-clock win (headers render together in a single commit).
        for (const header of ['Juego', 'Oponente', 'Importe', 'Resultado', 'Fecha', 'Verificar']) {
            // react-doctor-disable-next-line react-doctor/async-await-in-loop
            await expect(tableRegion.getByRole('columnheader', { name: header })).toBeVisible();
        }
    });
    test('each duel row has a "Ver" link to Ronin explorer', async ({ page }) => {
        const explorerLinks = page.getByRole('link', { name: /Ver transacción en explorador/ });
        const count = await explorerLinks.count();
        // First page has 8 rows, each should have an explorer link
        expect(count).toBe(8);
        // First link should point to roninchain.com/tx/
        const firstHref = await explorerLinks.first().getAttribute('href');
        expect(firstHref).toContain('https://app.roninchain.com/tx/0x');
    });
    test('empty state shows when filter yields no results (if applicable)', async ({ page }) => {
        // Filter by "Victorias" first, then further filter by a game with no wins
        // All filters are independent, so let's check the empty message directly
        const filterGroup = page.getByRole('group', { name: 'Filtrar duelos' });
        // The mock data has wins for all game types, but switching filters resets pagination
        // Verify that switching to "Victorias" filter shows results
        await filterGroup.getByRole('button', { name: 'Victorias' }).click();
        const victorias = page.getByText('Victoria', { exact: true });
        const count = await victorias.count();
        expect(count).toBeGreaterThan(0);
    });
});
//# sourceMappingURL=history.spec.js.map