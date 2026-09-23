/**
 * Page Object Model for error pages and route guards.
 *
 * Encapsulates locators for the 404 page and route-guard redirects.
 * Used by error.spec.ts to assert error-state UI and navigation.
 *
 * Follows e2e-testing-patterns/pattern/page-object-model.
 */

import { expect, type Locator, type Page } from '@playwright/test';

export class ErrorsPage {
  readonly page: Page;

  // 404 page locators
  readonly notFoundCode: Locator;
  readonly notFoundHeading: Locator;
  readonly backToHomeLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.notFoundCode = page.getByText('404');
    this.notFoundHeading = page.getByRole('heading', { name: /Página no encontrada/i });
    this.backToHomeLink = page.getByRole('link', { name: /Volver al inicio/i });
  }

  // Actions
  async navigateTo(path: string): Promise<void> {
    await this.page.goto(path);
  }

  async clickBackToHome(): Promise<void> {
    await this.backToHomeLink.click();
  }

  // Assertions
  async assertNotFound(): Promise<void> {
    await expect(this.notFoundCode).toBeVisible();
    await expect(this.notFoundHeading).toBeVisible();
  }

  async assertBackToHomeVisible(): Promise<void> {
    await expect(this.backToHomeLink).toBeVisible();
  }

  async assertRedirectedToLobby(): Promise<void> {
    await this.page.waitForURL('**/lobby', { timeout: 10_000 });
    expect(this.page.url()).toContain('/lobby');
  }
}
