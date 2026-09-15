import { expect, test } from '@playwright/test';
import { connectWallet } from './helpers';

test.describe('Wallet overview page', () => {
  test('loads and shows balance heading', async ({ page }) => {
    await page.goto('/wallet');
    await expect(page.getByRole('heading', { name: 'Balance', level: 1 })).toBeVisible();
    await expect(page.getByText('Tu Billetera')).toBeVisible();
  });

  test('after connecting wallet, shows 250.00 USDC balance', async ({ page }) => {
    await page.goto('/wallet');
    await connectWallet(page);

    // Balance card shows 250.00
    await expect(page.getByText('250.00').first()).toBeVisible();
    await expect(page.getByText('USDC').first()).toBeVisible();
  });

  test('balance card and escrow card are both visible', async ({ page }) => {
    await page.goto('/wallet');
    await connectWallet(page);

    // Balance card: "Disponible" label
    await expect(page.getByText('Disponible')).toBeVisible();
    // Escrow card: "En escrow" label
    await expect(page.getByText('En escrow')).toBeVisible();
  });

  test('transaction list shows 8 mock transactions when connected', async ({ page }) => {
    await page.goto('/wallet');
    await connectWallet(page);

    // Transaction list header
    await expect(page.getByRole('heading', { name: 'Transacciones', level: 2 })).toBeVisible();

    // 8 transaction items in the list — scope to the list container to exclude nav <li> items
    const txList = page.locator('[aria-label="Transacciones recientes"]');
    const listItems = txList.getByRole('listitem');
    await expect(listItems).toHaveCount(8);
  });

  test('deposit and withdraw action buttons are visible', async ({ page }) => {
    await page.goto('/wallet');
    await connectWallet(page);

    await expect(page.getByRole('link', { name: 'Ir a depositar USDC' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir a retirar USDC' })).toBeVisible();
  });
});

test.describe('Wallet deposit page', () => {
  test.beforeEach(async ({ page }) => {
    // Connect on /wallet and navigate via the link: page.goto would reset the
    // mock wallet's React state (same rule as the withdraw describe below).
    await page.goto('/wallet');
    await connectWallet(page);
    await page.getByRole('link', { name: /depositar/i }).click();
    await page.waitForURL('**/wallet/deposit');
  });

  test('loads with heading and step indicator', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Depositar USDC', level: 1 })).toBeVisible();
    await expect(page.getByText('Dos pasos: aprueba y luego deposita')).toBeVisible();
  });

  test('default amount is 50.00', async ({ page }) => {
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });
    await expect(amountInput).toHaveValue('50.00');
  });

  test('quick amount pills (10, 25, 50, 100, 250) change the input value', async ({ page }) => {
    const pillGroup = page.getByRole('group', { name: 'Montos rápidos' });
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });

    // Click 10 pill
    await pillGroup.getByRole('button', { name: 'Seleccionar 10 USDC' }).click();
    await expect(amountInput).toHaveValue('10.00');

    // Click 25 pill
    await pillGroup.getByRole('button', { name: 'Seleccionar 25 USDC' }).click();
    await expect(amountInput).toHaveValue('25.00');

    // Click 100 pill
    await pillGroup.getByRole('button', { name: 'Seleccionar 100 USDC' }).click();
    await expect(amountInput).toHaveValue('100.00');

    // Click 250 pill
    await pillGroup.getByRole('button', { name: 'Seleccionar 250 USDC' }).click();
    await expect(amountInput).toHaveValue('250.00');

    // Click 50 pill (back to default)
    await pillGroup.getByRole('button', { name: 'Seleccionar 50 USDC' }).click();
    await expect(amountInput).toHaveValue('50.00');
  });

  test('CTA button shows "Aprobar {X} USDC" with the correct amount', async ({ page }) => {
    // Default 50.00
    const ctaBtn = page.getByRole('button', { name: /Aprobar.*USDC/ });
    await expect(ctaBtn).toBeVisible();
    await expect(ctaBtn).toContainText('Aprobar 50.00 USDC');

    // Change amount via pill
    const pillGroup = page.getByRole('group', { name: 'Montos rápidos' });
    await pillGroup.getByRole('button', { name: 'Seleccionar 100 USDC' }).click();
    await expect(ctaBtn).toContainText('Aprobar 100.00 USDC');
  });

  test('CTA button is disabled when amount is cleared', async ({ page }) => {
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });
    const ctaBtn = page.getByRole('button', { name: /Aprobar.*USDC/i });

    // Default state: button enabled
    await expect(ctaBtn).toBeEnabled();

    // Clear the input
    await amountInput.fill('');
    // Button should show fallback text and be disabled
    await expect(page.getByRole('button', { name: 'Aprobar USDC' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprobar USDC' })).toBeDisabled();
  });

  test('shows security notes about exact approval', async ({ page }) => {
    await expect(page.getByText('Sin comisión de depósito')).toBeVisible();
    await expect(
      page.getByText('Aprobación exacta: nunca pedimos acceso ilimitado a tu USDC'),
    ).toBeVisible();
  });

  test('back link navigates to /wallet', async ({ page }) => {
    await page.getByRole('link', { name: 'Volver a billetera' }).click();
    await page.waitForURL('**/wallet');
  });
});

test.describe('Wallet withdraw page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/wallet');
    await connectWallet(page);
    // Navigate via the withdraw link to preserve wallet connection state
    // (page.goto would reset React state)
    await page.getByRole('link', { name: 'Ir a retirar USDC' }).click();
    await page.waitForURL('**/wallet/withdraw');
  });

  test('loads with heading', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Retirar USDC', level: 1 })).toBeVisible();
    await expect(page.getByText('Fondos enviados directamente a tu billetera')).toBeVisible();
  });

  test('shows destination address when connected (truncated 0x7a3F...)', async ({ page }) => {
    // The truncated mock address appears in both nav and destination —
    // scope to the main content area to avoid strict mode violation
    const main = page.getByRole('main');
    await expect(main.getByText(/0x7a3F/i)).toBeVisible();
    await expect(main.getByText('Billetera conectada')).toBeVisible();
  });

  test('"Max" button fills with full balance (250.00)', async ({ page }) => {
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });

    await page.getByRole('button', { name: 'Seleccionar monto máximo disponible' }).click();

    await expect(amountInput).toHaveValue('250.00');
  });

  test('shows "Saldo insuficiente" when amount exceeds balance', async ({ page }) => {
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });

    // Type an amount larger than 250.00
    await amountInput.fill('999.99');

    const ctaBtn = page.getByRole('button', { name: 'Saldo insuficiente' });
    await expect(ctaBtn).toBeVisible();
    await expect(ctaBtn).toBeDisabled();
  });

  test('CTA button shows "Retirar {X} USDC" with valid amount', async ({ page }) => {
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });

    // Default amount is 50.00
    await expect(amountInput).toHaveValue('50.00');

    const ctaBtn = page.getByRole('button', { name: /Retirar.*USDC/ });
    await expect(ctaBtn).toContainText('Retirar 50.00 USDC');
    await expect(ctaBtn).toBeEnabled();
  });

  test('quick amount pills change the input value', async ({ page }) => {
    const pillGroup = page.getByRole('group', { name: 'Montos rápidos' });
    const amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });

    // Withdraw pills: 25, 50, 100, 250
    await pillGroup.getByRole('button', { name: 'Seleccionar 25 USDC' }).click();
    await expect(amountInput).toHaveValue('25.00');

    await pillGroup.getByRole('button', { name: 'Seleccionar 250 USDC' }).click();
    await expect(amountInput).toHaveValue('250.00');
  });

  test('shows available balance label with 250.00', async ({ page }) => {
    await expect(page.getByText('Disponible para retirar')).toBeVisible();
    await expect(page.getByText('250.00').first()).toBeVisible();
  });

  test('back link navigates to /wallet', async ({ page }) => {
    await page.getByRole('link', { name: 'Volver a billetera' }).click();
    await page.waitForURL('**/wallet');
  });

  test('shows informational notes about withdrawal', async ({ page }) => {
    await expect(
      page.getByText('Los retiros se procesan on-chain: una sola transacción'),
    ).toBeVisible();
    await expect(page.getByText('Gas pagado por tu billetera en RON')).toBeVisible();
    await expect(page.getByText(/Normalmente completa en ~6 segundos/)).toBeVisible();
  });
});

// The disconnected half of the same gate. Every test above connects first, so
// without this one nothing would fail if the "no wallet" branch regressed — the
// happy path would still render its own labels and every assertion would pass.
test.describe('Wallet — disconnected', () => {
  test('deposit CTA is disabled and asks for a wallet when none is connected', async ({ page }) => {
    await page.goto('/wallet/deposit');

    const cta = page.getByRole('button', { name: 'Conectar billetera primero' });
    await expect(cta).toBeVisible();
    await expect(cta).toBeDisabled();
  });

  test('withdraw page states no wallet is connected instead of showing an address', async ({
    page,
  }) => {
    await page.goto('/wallet/withdraw');

    await expect(page.getByText('Sin billetera conectada')).toBeVisible();
    await expect(page.getByRole('main').getByText(/0x7a3F/i)).toHaveCount(0);
  });
});
