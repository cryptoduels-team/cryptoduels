/**
 * Page Object Model for the CryptoDuels wallet flow.
 *
 * Encapsulates locators and high-level actions for /wallet, /wallet/deposit
 * and /wallet/withdraw. Used by wallet.spec.ts (and any test that interacts
 * with balance/deposit/withdraw screens).
 *
 * Follows e2e-testing-patterns/pattern/page-object-model.
 */

import { expect, type Locator, type Page } from '@playwright/test';

export class WalletPage {
  readonly page: Page;

  // --- /wallet (overview) locators ---
  readonly connectButton: Locator;
  readonly balanceAmount: Locator;
  readonly balanceLabel: Locator;
  readonly escrowLabel: Locator;

  // --- /wallet/deposit locators ---
  readonly depositHeading: Locator;
  readonly amountInput: Locator;
  readonly quickPills: Locator;
  readonly approveCta: Locator;
  readonly securityNote: Locator;
  readonly backLink: Locator;

  // --- /wallet/withdraw locators ---
  readonly withdrawHeading: Locator;
  readonly maxButton: Locator;
  readonly insufficientAlert: Locator;
  readonly withdrawCta: Locator;
  readonly destinationAddress: Locator;

  constructor(page: Page) {
    this.page = page;
    this.connectButton = page.getByRole('button', { name: /conectar/i });
    this.balanceAmount = page.getByText('250.00').first();
    this.balanceLabel = page.getByText('Disponible');
    this.escrowLabel = page.getByText('En escrow');

    this.depositHeading = page.getByRole('heading', { name: 'Depositar USDC', level: 1 });
    this.amountInput = page.getByRole('textbox', { name: 'Monto en USDC' });
    this.quickPills = page.getByRole('group', { name: 'Montos rápidos' });
    this.approveCta = page.getByRole('button', { name: /Aprobar.*USDC/ });
    this.securityNote = page.getByText('Sin comisión de depósito');
    this.backLink = page.getByRole('link', { name: 'Volver a billetera' });

    this.withdrawHeading = page.getByRole('heading', { name: 'Retirar USDC', level: 1 });
    this.maxButton = page.getByRole('button', { name: 'Seleccionar monto máximo disponible' });
    this.insufficientAlert = page.getByRole('button', { name: 'Saldo insuficiente' });
    this.withdrawCta = page.getByRole('button', { name: /Retirar.*USDC/ });
    this.destinationAddress = page.getByRole('main').locator('[class*="0x"]');
  }

  // --- Navigation ---
  async goto(): Promise<void> {
    await this.page.goto('/wallet');
  }

  async goToDeposit(): Promise<void> {
    await this.page.getByRole('link', { name: /depositar/i }).click();
    await this.page.waitForURL('**/wallet/deposit');
  }

  async goToWithdraw(): Promise<void> {
    await this.page.getByRole('link', { name: /retirar/i }).click();
    await this.page.waitForURL('**/wallet/withdraw');
  }

  async goBackToWallet(): Promise<void> {
    await this.backLink.click();
    await this.page.waitForURL('/wallet');
  }

  // --- Overview assertions ---
  async assertConnected(): Promise<void> {
    await expect(this.balanceAmount).toBeVisible();
    await expect(this.balanceLabel).toBeVisible();
    await expect(this.escrowLabel).toBeVisible();
  }

  async assertBalanceText(): Promise<void> {
    await expect(this.balanceAmount).toBeVisible();
  }

  // --- Deposit actions ---
  async selectQuickAmount(label: string): Promise<void> {
    await this.quickPills
      .getByRole('button', { name: new RegExp(`Seleccionar ${label} USDC`) })
      .click();
  }

  async setAmount(value: string): Promise<void> {
    await this.amountInput.fill(value);
  }

  async assertDepositAmount(value: string): Promise<void> {
    await expect(this.amountInput).toHaveValue(value);
  }

  async assertApproveButtonContains(amount: string): Promise<void> {
    await expect(this.approveCta).toContainText(`Aprobar ${amount} USDC`);
  }

  async assertSecurityNoteVisible(): Promise<void> {
    await expect(this.securityNote).toBeVisible();
  }

  // --- Withdraw actions ---
  async clickMax(): Promise<void> {
    await this.maxButton.click();
  }

  async assertWithdrawAmount(value: string): Promise<void> {
    await expect(this.amountInput).toHaveValue(value);
  }

  async assertInsufficientWhenAmount(value: string): Promise<void> {
    await this.setAmount(value);
    await expect(this.insufficientAlert).toBeVisible();
    await expect(this.insufficientAlert).toBeDisabled();
  }
}
