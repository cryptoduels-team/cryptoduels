---
name: e2e-testing-patterns
description: Master end-to-end testing with Playwright to build reliable test suites that catch bugs, improve confidence, and enable fast deployment. Use when implementing E2E tests, debugging flaky tests, or establishing testing standards.
trigger: "cuando implementes tests E2E con Playwright, debuggees tests flaky, o establezcas estandares"
scope: shared
auto_invoke:
  - "implementar tests E2E Playwright"
  - "debuggear tests flaky"
  - "configurar test automation"
  - "establecer testing standards"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# E2E Testing Patterns (Playwright)

> Proyecto usa `@playwright/test ^1.58.1`. Verificado: 2026-03-18. Ultima estable: v1.58.2 (2026-02-06). v1.59 en desarrollo.

Build reliable, fast, and maintainable end-to-end test suites with Playwright that provide confidence to ship code quickly and catch regressions before users do.

## When to Use This Skill

- Implementing end-to-end test automation
- Debugging flaky or unreliable tests
- Testing critical user workflows
- Setting up CI/CD test pipelines
- Testing across multiple browsers
- Validating accessibility requirements
- Establishing E2E testing standards

## Core Concepts

### What to Test with E2E

- Critical user journeys (login, client creation, contract pipeline)
- Complex interactions (wizard flows, multi-step forms, dialog workflows)
- Cross-browser compatibility
- Real API integration
- Authentication and RBAC flows

### What NOT to Test with E2E

- Unit-level logic (use Vitest unit tests)
- API contracts (use Vitest integration tests)
- Edge cases (too slow for E2E)
- Internal implementation details

### The Testing Pyramid

```
        /\
       /E2E\         Few, focused on critical paths (*.spec.ts)
      /-----\
     /Integr\        More, test API routes (*.test.ts)
    /--------\
   /Unit Tests\      Many, fast, isolated (*.test.ts)
  /------------\
```

## Project Configuration

```typescript
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  testIgnore: ['**/unit/**', '**/integration/**'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});
```

E2E tests live in `tests/e2e/` with the `.spec.ts` extension. Run with `npx playwright test`.

## Locator Best Practices

Playwright locators auto-wait and auto-retry. Always prefer semantic locators over CSS selectors.

**Locator priority (best to worst):**

| Method | When to Use | Example |
|--------|-------------|---------|
| `getByRole()` | Buttons, headings, links, dialogs | `page.getByRole('button', { name: 'Crear Cliente' })` |
| `getByLabel()` | Form inputs with visible labels | `page.getByLabel('Email')` |
| `getByText()` | Static text content | `page.getByText('Pipeline de Contratos')` |
| `getByTestId()` | No semantic locator available | `page.getByTestId('contract-status')` |
| `getByPlaceholder()` | Inputs with placeholder text | `page.getByPlaceholder('Buscar...')` |
| CSS selectors | Last resort only | `page.locator('input[name="dniCif"]')` |

```typescript
// BAD - brittle CSS selectors
await page.click('.btn.btn-primary.submit-button');
await page.locator('div > form > div:nth-child(2) > input').fill('text');

// GOOD - semantic locators
await page.getByRole('button', { name: 'Guardar' }).click();
await page.getByLabel('Nombre').fill('Empresa ABC');

// GOOD - role-based for shadcn/ui components
await page.getByRole('combobox').click();
await page.getByRole('option', { name: 'Pyme' }).click();

// OK - test IDs when no semantic alternative exists
await page.getByTestId('consumption-chart').isVisible();
```

## Web-First Assertions

Playwright assertions auto-retry until the condition is met or the timeout expires. Always use `expect()` with a locator for automatic waiting.

```typescript
// BAD - no auto-retry, immediately fails if not ready
const text = await page.textContent('.status');
expect(text).toBe('Activado');

// GOOD - auto-retries until element has expected text
await expect(page.getByTestId('status')).toHaveText('Activado');

// Common web-first assertions
await expect(page.getByRole('dialog')).toBeVisible();
await expect(page.getByRole('dialog')).toBeHidden();
await expect(page.getByRole('button', { name: 'Enviar' })).toBeEnabled();
await expect(page.getByRole('button', { name: 'Enviar' })).toBeDisabled();
await expect(page).toHaveURL('/dashboard');
await expect(page).toHaveTitle(/CryptoDuels/);
await expect(page.getByRole('row')).toHaveCount(5);
await expect(page.getByLabel('Email')).toHaveValue('user@example.com');
```

## Page Object Model

Encapsulate page logic into classes with typed locators. Each page object owns its locators and exposes user-facing actions.

```typescript
// tests/e2e/pages/LoginPage.ts
import { expect, type Locator, type Page } from '@playwright/test';

export class LoginPage {
  readonly page: Page;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.emailInput = page.getByLabel('Email');
    this.passwordInput = page.getByLabel('Contraseña');
    this.submitButton = page.getByRole('button', { name: 'Iniciar Sesión' });
  }

  async goto(): Promise<void> {
    await this.page.goto('/login');
  }

  async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}

// tests/e2e/pages/ClientesPage.ts
import { expect, type Locator, type Page } from '@playwright/test';

export class ClientesPage {
  readonly page: Page;
  readonly newClientButton: Locator;
  readonly dialog: Locator;

  constructor(page: Page) {
    this.page = page;
    this.newClientButton = page.getByRole('button', { name: 'Nuevo Cliente' });
    this.dialog = page.getByRole('dialog');
  }

  async goto(): Promise<void> {
    await this.page.goto('/clientes');
  }

  async openNewClientDialog(): Promise<void> {
    await this.newClientButton.click();
    await expect(this.dialog).toBeVisible();
  }

  async createClient(name: string, dni: string): Promise<void> {
    await this.page.locator('input[name="nombre"]').fill(name);
    await this.page.locator('input[name="dniCif"]').fill(dni);
    await this.page.getByRole('button', { name: 'Crear Cliente' }).click();
    await expect(this.dialog).toBeHidden();
  }

  async expectClientVisible(name: string): Promise<void> {
    await expect(this.page.getByText(name)).toBeVisible();
  }
}
```

### Using Page Objects in Tests

```typescript
import { test, expect } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';
import { ClientesPage } from './pages/ClientesPage';

test('should create a new client', async ({ page }) => {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login('admin@cryptoduels.com', 'admin123');
  await expect(page).toHaveURL(/dashboard/);

  const clientesPage = new ClientesPage(page);
  await clientesPage.goto();
  await clientesPage.openNewClientDialog();

  const name = `Cliente E2E ${Date.now()}`;
  await clientesPage.createClient(name, 'B12345678');
  await clientesPage.expectClientVisible(name);
});
```

## Fixtures

Fixtures provide reusable setup/teardown logic and typed test context. Extend the base `test` object to share common setup across tests.

```typescript
// tests/e2e/fixtures.ts
import { test as base, type Page } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';

export const test = base.extend<{ authenticatedPage: Page }>({
  authenticatedPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(
      process.env.E2E_ADMIN_EMAIL || 'admin@cryptoduels.com',
      process.env.E2E_ADMIN_PASSWORD || 'admin123',
    );
    await use(page);
    // Teardown runs after the test (optional cleanup)
  },
});
export { expect } from '@playwright/test';

// Usage - tests start already authenticated
import { test, expect } from './fixtures';

test('dashboard shows recent contracts', async ({ authenticatedPage: page }) => {
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Contratos Recientes')).toBeVisible();
});
```

## Waiting Strategies

```typescript
// BAD - fixed timeouts are flaky
await page.waitForTimeout(3000);

// GOOD - web-first assertions auto-wait
await expect(page.getByText('Guardado')).toBeVisible();
await expect(page.getByRole('button', { name: 'Enviar' })).toBeEnabled();

// GOOD - wait for navigation
await expect(page).toHaveURL('/contratos');

// GOOD - wait for API response before asserting
const responsePromise = page.waitForResponse(
  (response) => response.url().includes('/api/clientes') && response.status() === 200,
);
await page.getByRole('button', { name: 'Guardar' }).click();
await responsePromise;
await expect(page.getByText('Cliente creado')).toBeVisible();

// GOOD - wait for load state after navigation
await page.goto('/estudios');
await page.waitForLoadState('networkidle');
```

## Network Mocking

```typescript
// Mock API error responses
test('shows error when API fails', async ({ page }) => {
  await page.route('**/api/clientes', (route) => {
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Error del servidor' },
      }),
    });
  });

  await page.goto('/clientes');
  await expect(page.getByText('Error del servidor')).toBeVisible();
});

// Mock slow network to test loading states
test('shows loading state', async ({ page }) => {
  await page.route('**/api/contratos', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });

  await page.goto('/contratos');
  await expect(page.getByText('Cargando')).toBeVisible();
});
```

## Visual Regression and Accessibility

```typescript
// Visual regression with built-in screenshot comparison
test('dashboard matches snapshot', async ({ page }) => {
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveScreenshot('dashboard.png', { fullPage: true, maxDiffPixels: 100 });
});

// Accessibility testing with @axe-core/playwright
import AxeBuilder from '@axe-core/playwright';

test('page has no accessibility violations', async ({ page }) => {
  await page.goto('/clientes');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
```

## Test Organization with test.step

Use `test.step` to organize complex multi-step flows and get better HTML report output.

```typescript
test('complete contract creation flow', async ({ page }) => {
  await test.step('Login as admin', async () => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login('admin@cryptoduels.com', 'admin123');
  });

  await test.step('Create client', async () => {
    await page.goto('/clientes');
    await page.getByRole('button', { name: 'Nuevo Cliente' }).click();
    await page.locator('input[name="nombre"]').fill('E2E Corp');
    await page.getByRole('button', { name: 'Crear Cliente' }).click();
  });
});
```

## Debugging

```bash
npx playwright test --headed                       # Watch the browser
npx playwright test --debug                        # Step through with inspector
npx playwright test tests/e2e/clientes.spec.ts     # Run single file
npx playwright show-report                         # View HTML report
npx playwright test --update-snapshots             # Update visual snapshots
```

```typescript
await page.pause();                                  // Open Playwright Inspector
await page.screenshot({ path: 'debug-screenshot.png' }); // Screenshot mid-test

// Log network traffic for debugging
page.on('request', (req) => console.log('>>', req.method(), req.url()));
page.on('response', (res) => console.log('<<', res.status(), res.url()));
```

## Best Practices Checklist

1. **Use semantic locators** -- `getByRole`, `getByLabel`, `getByText` over CSS selectors
2. **Use web-first assertions** -- they auto-retry and reduce flakiness
3. **Use Page Object Model** -- encapsulate page logic, keep tests readable
4. **Keep tests independent** -- each test runs in isolation, no shared state
5. **Clean up test data** -- create and destroy test data within each test or fixture
6. **Avoid fixed timeouts** -- use `expect()` assertions or `waitForResponse` instead
7. **Test user behavior** -- click, fill, see -- not internal implementation
8. **Use `test.step`** -- organize complex flows for better reporting
9. **Mock external services** -- use `page.route()` for third-party APIs
10. **Run in CI with retries** -- set `retries: 2` in CI to handle transient failures

## Playwright 1.58 Changes

> v1.58.0 (2026-01-30) — v1.58.2 (2026-02-06, ultima estable)

### Removals

| Eliminado | Alternativa |
|-----------|-------------|
| `_react` y `_vue` selectors | Usar locators estandar (getByRole, getByTestId) |
| `:light` selector engine suffix | Usar CSS selectors estandar |
| `devtools` option en `browserType.launch()` | Usar `args: ['--auto-open-devtools-for-tabs']` |
| macOS 13 support para WebKit | Actualizar macOS o mantener version anterior |

### Nuevas APIs y Features

- `browserType.connectOverCDP()` acepta opcion `isLocal` para optimizar conexiones locales.
- **`testConfig.failOnFlakyTests`** — falla el test run si detecta tests flaky. Util en CI/CD.
- **`testConfig.webServer.wait`** — espera hasta que los logs del webserver coincidan con una regex antes de ejecutar tests.
- **`expect(locator).toContainClass()`** — assert ergonomico de class names individuales.
- **Aria Snapshots** — nuevas propiedades `/children` (matching estricto) y `/url` (para links).

### Playwright Agents (LLM-driven)

Tres agentes para testing asistido por IA:

| Agente | Funcion |
|--------|---------|
| `planner` | Explora la app y genera un test plan en Markdown |
| `generator` | Transforma el plan en archivos `.spec.ts` |
| `healer` | Ejecuta tests y repara automaticamente los que fallan |

### HTML Report Improvements

- Tab Timeline en Speedboard para merged reports.
- Theme `'system'` que sigue dark/light del OS.
- `Cmd/Ctrl+F` en code editors dentro del reporte.
- Panel Network reorganizado con JSON auto-formateado.

### Token-Efficient CLI Mode

Nuevo modo `playwright-cli` optimizado para coding agents — reduce tokens enviados al LLM al no forzar snapshots.

## Common Pitfalls

| Pitfall | Solution |
|---------|----------|
| Flaky tests | Replace `waitForTimeout` with web-first assertions |
| Slow tests | Mock external APIs with `page.route()`, run in parallel |
| Brittle selectors | Use `getByRole`, `getByLabel`, `getByTestId` |
| Coupled tests | Each test must work independently |
| No cleanup | Use fixtures with teardown or create unique test data |
| Testing implementation | Assert on visible UI behavior, not DOM structure |
| Over-testing with E2E | Move edge cases to unit/integration tests |
