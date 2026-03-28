import { test, expect } from '@playwright/test';

test.describe('Toast demo page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/toast-demo');
  });

  test('loads in dev mode with heading and description', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Toast demo', level: 1 })).toBeVisible();
    await expect(page.getByText('Prueba las notificaciones de Sileo')).toBeVisible();
  });

  test('clicking "Success" button shows a success toast', async ({ page }) => {
    await page.getByRole('button', { name: 'Success' }).click();

    // Sileo toasts render with data-sileo-toast attribute
    const toast = page.locator('[data-sileo-toast]').first();
    await expect(toast).toBeVisible({ timeout: 3000 });

    // Toast should contain the success title
    await expect(toast.locator('[data-sileo-title]')).toContainText('Victoria');
  });

  test('clicking "Error" button shows an error toast', async ({ page }) => {
    await page.getByRole('button', { name: 'Error' }).click();

    const toast = page.locator('[data-sileo-toast]').first();
    await expect(toast).toBeVisible({ timeout: 3000 });

    // Toast should contain the error title
    await expect(toast.locator('[data-sileo-title]')).toContainText('Error');
  });

  test('toast auto-dismisses after ~5 seconds', async ({ page }) => {
    await page.getByRole('button', { name: 'Success' }).click();

    const toast = page.locator('[data-sileo-toast]').first();
    await expect(toast).toBeVisible({ timeout: 3000 });

    // Wait for auto-dismiss (5s duration + animation buffer)
    await expect(toast).toBeHidden({ timeout: 8000 });
  });

  test('"Borrar todo" button removes all visible toasts', async ({ page }) => {
    // Fire two toasts
    await page.getByRole('button', { name: 'Success' }).click();
    await page.getByRole('button', { name: 'Error' }).click();

    // Wait for at least one toast to appear
    await expect(page.locator('[data-sileo-toast]').first()).toBeVisible({ timeout: 3000 });

    // Click clear all
    await page.getByRole('button', { name: 'Borrar todo' }).click();

    // All toasts should be gone
    await expect(page.locator('[data-sileo-toast]')).toHaveCount(0, { timeout: 3000 });
  });

  test('multiple toasts can stack (up to 3)', async ({ page }) => {
    // Fire 3 different toasts in quick succession
    await page.getByRole('button', { name: 'Success' }).click();
    await page.getByRole('button', { name: 'Error' }).click();
    await page.getByRole('button', { name: 'Warning' }).click();

    // Wait for toasts to render
    await expect(page.locator('[data-sileo-toast]')).toHaveCount(3, { timeout: 5000 });
  });

  test('clicking "Warning" button shows a warning toast', async ({ page }) => {
    await page.getByRole('button', { name: 'Warning' }).click();

    const toast = page.locator('[data-sileo-toast]').first();
    await expect(toast).toBeVisible({ timeout: 3000 });
    await expect(toast.locator('[data-sileo-title]')).toContainText('Aviso');
  });

  test('clicking "Info" button shows an info toast', async ({ page }) => {
    await page.getByRole('button', { name: 'Info' }).click();

    const toast = page.locator('[data-sileo-toast]').first();
    await expect(toast).toBeVisible({ timeout: 3000 });
    await expect(toast.locator('[data-sileo-title]')).toContainText('Info');
  });

  test('exceeding MAX_TOASTS (3) clears older toasts before adding new one', async ({
    page,
  }) => {
    // Fire 4 toasts — the 4th should trigger a clear of previous toasts
    await page.getByRole('button', { name: 'Success' }).click();
    await page.getByRole('button', { name: 'Error' }).click();
    await page.getByRole('button', { name: 'Warning' }).click();

    // Wait for 3 to be visible
    await expect(page.locator('[data-sileo-toast]')).toHaveCount(3, { timeout: 5000 });

    // Fire a 4th — guardedEmit clears all, then adds the new one
    await page.getByRole('button', { name: 'Info' }).click();

    // After clear + new toast, should have 1 toast visible
    await expect(page.locator('[data-sileo-toast]')).toHaveCount(1, { timeout: 5000 });
  });
});
