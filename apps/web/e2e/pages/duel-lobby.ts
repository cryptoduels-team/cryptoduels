/**
 * Page Object Model for the CryptoDuels duel lobby.
 *
 * Encapsulates locators and high-level actions for the /lobby route.
 * Used by tests that join duels via the matchmaking flow.
 *
 * Follows e2e-testing-patterns/pattern/page-object-model.
 */

import { expect, type Locator, type Page } from '@playwright/test';

export class DuelLobby {
  readonly page: Page;

  // Locators
  readonly connectButton: Locator;
  readonly gameModeInstant: Locator;
  readonly gameModeChess: Locator;
  readonly gameModePong: Locator;
  readonly tierRadios: Locator;
  readonly searchButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.connectButton = page.getByRole('button', { name: /conectar/i });
    this.gameModeInstant = page.getByRole('radio', { name: /instant/i });
    this.gameModeChess = page.getByRole('radio', { name: /ajedrez/i });
    this.gameModePong = page.getByRole('radio', { name: /pong/i });
    this.tierRadios = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
    this.searchButton = page.getByRole('button', { name: /buscar oponente/i });
  }

  // Actions
  async goto(): Promise<void> {
    await this.page.goto('/lobby');
  }

  async connectWallet(): Promise<void> {
    if (await this.connectButton.isVisible({ timeout: 3000 })) {
      await this.connectButton.click();
    }
  }

  async selectGameMode(mode: 'instant' | 'chess' | 'pong'): Promise<void> {
    if (mode === 'chess') {
      await this.gameModeChess.click();
    } else if (mode === 'pong') {
      await this.gameModePong.click();
    }
    // instant is default
  }

  async selectTier(index: number): Promise<void> {
    await this.tierRadios.getByRole('radio').nth(index).click();
  }

  async searchOpponent(): Promise<void> {
    await this.searchButton.click();
  }

  async waitForMatchmaking(): Promise<void> {
    await this.page.waitForURL('**/matchmaking**', { timeout: 15_000 });
  }

  // Assertions
  async assertTitle(): Promise<void> {
    await expect(this.page).toHaveTitle(/CryptoDuels/);
  }
}
