/**
 * Page Object Model for the CryptoDuels landing page.
 *
 * Encapsulates locators and high-level actions for the / route.
 * Follows e2e-testing-patterns/pattern/page-object-model: each page
 * as a class with encapsulated locators and high-level actions.
 */

import { expect, type Locator, type Page } from '@playwright/test';

export class LandingPage {
  readonly page: Page;

  // Locators
  readonly heading: Locator;
  readonly heroSection: Locator;
  readonly startCta: Locator;
  readonly gamesSection: Locator;
  readonly howItWorksSection: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 1 });
    this.heroSection = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: /Duelos por USDC/i }) });
    this.startCta = page.getByRole('link', { name: /Empezar a jugar/i });
    this.gamesSection = page.locator('#juegos');
    this.howItWorksSection = page.locator('#how-it-work');
  }

  // Actions
  async goto(): Promise<void> {
    await this.page.goto('/');
  }

  async clickStart(): Promise<void> {
    await this.startCta.click();
  }

  async getGamesSection(): Promise<Locator> {
    await this.gamesSection.scrollIntoViewIfNeeded();
    return this.gamesSection;
  }

  async getHowItWorksSection(): Promise<Locator> {
    await this.howItWorksSection.scrollIntoViewIfNeeded();
    return this.howItWorksSection;
  }

  // Assertions
  async assertTitle(): Promise<void> {
    await expect(this.page).toHaveTitle(/CryptoDuels/);
  }

  async assertHeroVisible(): Promise<void> {
    await expect(this.heroSection).toBeVisible();
    await expect(this.startCta).toBeVisible();
    // Hero content checks
    await expect(this.page.getByText('Duelos por USDC.')).toBeVisible();
    await expect(this.page.getByText('Gana al instante.')).toBeVisible();
  }
}
