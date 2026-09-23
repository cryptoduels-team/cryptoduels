/**
 * Page Object Model for toast notifications in CryptoDuels.
 *
 * Encapsulates locators and actions for the Sileo toast system.
 * Used by tests that verify toast notifications appear after actions.
 *
 * Follows e2e-testing-patterns/pattern/page-object-model.
 */

import { expect, type Locator, type Page } from '@playwright/test';

export class ToastPage {
  readonly page: Page;

  // Locators
  readonly toastContainer: Locator;

  constructor(page: Page) {
    this.page = page;
    this.toastContainer = page.locator('[data-toast-root], .sileo-toast, [role="status"]');
  }

  // Actions
  async waitForToast(timeout = 5000): Promise<void> {
    await expect(this.toastContainer).toBeVisible({ timeout });
  }

  // Assertions
  async assertToastContains(text: string): Promise<void> {
    await expect(this.toastContainer).toContainText(text);
  }

  async assertNoToast(): Promise<void> {
    // Sileo toasts mount in a portal; the container may exist but be empty.
    // Check that no visible toast elements are present.
    const count = await this.toastContainer.count();
    if (count > 0) {
      const isVisible = await this.toastContainer.first().isVisible({ timeout: 1000 });
      if (isVisible) {
        throw new Error(`Expected no visible toast, but found one`);
      }
    }
  }
}
