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

> Proyecto usa `@playwright/test 1.63.0`. Verificado: 2026-09-08. Ultima estable: **v1.63.0** (2026-09-04). **v1.63.0**: Test locks (`lock` option en `test()`/`test.describe()` — tests con mismo lock name nunca corren concurrentes cross-file/worker/project; reemplaza aislamiento complejo de workers para MockVRFCoordinator). Locate across frames sin selector (`page.frameLocator().getByRole('button')` — para Tanto Widget iframe modal). `locator.visible()` — replacement recomendado de `:visible` CSS. Step params/subtitle (`test.step('Login', async () => {}, { subtitle: 'as admin', params: { user: 'admin' } })` — structured data en trace viewer y HTML report). Aria + screen snapshots en traces (`trace: { snapshots: { dom: true, aria: true, screen: true } }` + `locator.ariaSnapshotJSON()`). `dialogclosed` event (`page.on('dialogclosed')` — para wallet dialogs). Perfetto reporter (Trace Event Format para `ui.perfetto.dev`). `opfs` en storage state. `httpCredentials` acepta array. `testOptions.reducedMotion/forcedColors/contrast`. `--add-reporter` (append sin reemplazar). `omitTags` para reporters. `npx playwright install --no-remove`. `npx playwright codegen --http-credentials`. HTML report duration waterfall. **BREAKING**: Ubuntu 20.04 eliminado; `@playwright/experimental-ct-*` packages deprecados (migrar a stories model de v1.62). Linux arm64 usa Chrome for Testing. **v1.62.1**: Bug fixes — `tsconfig "extends"` bare specifier, directory-form project references, accessibility snapshot button name fix, `page.evaluate()` branded type-checking. **v1.62.0**: AbortSignal, WebP screenshots, `Reporter.preprocess()`, `retryStrategy: 'isolated'`, `locator.waitForFunction()`, `apiResponse.timing()`, `credentials` en storage state, `scroll` option, `mergeFiles` reporter, `playwright-cli`, Playwright MCP bundleado, **component testing estable** (stories/galería). **v1.61.0**: WebAuthn passkeys, WebStorage API, `apiResponse.securityDetails()`/`serverAddr()`, video modes, `fullConfig.argv`, `testInfo.errors` AggregateError, `-G` shorthand, HAR+trace WS requests. **BREAKING v1.60**: `Locator.ariaRef()`, `handle` en `exposeBinding()`, `logger` en `connect()`, `videosPath`/`videoSize`. v1.60: `tracing.startHar()`/`stopHar()`, `locator.drop()`, `test.abort()`, ARIA `boxes`, `--test-list`. Direccion 2026: agentic workflows + AI-powered failure classification.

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
    // v1.63: para duel-lifecycle, usar aria+screen snapshots en traces
    // trace: { mode: 'on-first-retry', snapshots: { dom: true, aria: true, screen: true } },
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

### Selector Priority (strict order)
1. `getByRole` — accessible name (buttons, links, headings)
2. `getByLabel` — form fields with labels
3. `getByText` — visible text content
4. `getByTestId` — last resort only when semantic selectors are impossible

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

### v1.63: Locate across frames

`page.frameLocator()` sin selector busca en cualquier frame del subtree — ideal para Tanto Widget iframe modal:

```typescript
// BAD — need to locate the iframe first
const iframe = page.frameLocator('iframe[src*="tanto"]');
await iframe.getByRole('button', { name: 'Approve' }).click();

// GOOD — v1.63: searches any frame automatically
await page.frameLocator().getByRole('button', { name: 'Approve' }).click();
```

**CryptoDuels**: Tanto Widget renderiza en iframe — `page.frameLocator()` sin selector localiza el botón de approve USDC sin conocer el src exacto. Si matchea en múltiples frames, Playwright lanza error (single-frame resolution).

### v1.63: locator.visible()

`locator.visible()` retorna un locator que matchea solo elementos visibles — reemplaza `:visible` CSS:

```typescript
// BAD — CSS pseudo-class (deprecated en Playwright)
await page.locator('button:visible').click();

// GOOD — v1.63: explicit visibility filter
await page.locator('button').visible().click();
```

**CryptoDuels**: Para duel result animation donde Framer Motion AnimatePresence oculta/muestra elementos — usar `locator.visible()` para filtrar solo los visibles durante la transición.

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

Encapsulate page logic into classes. Each page object owns its locators and exposes user-facing actions.

```typescript
// tests/e2e/pages/WalletPage.ts — CryptoDuels example
export class WalletPage {
  constructor(readonly page: Page) {}

  readonly connectButton = this.page.getByRole('button', { name: /conectar wallet/i });
  readonly balanceDisplay = this.page.getByTestId('usdc-balance');
  readonly depositInput = this.page.getByLabel(/cantidad/i);
  readonly depositButton = this.page.getByRole('button', { name: /depositar/i });

  async connectWallet() {
    await this.connectButton.click();
    await expect(this.page.getByTestId('wallet-connected')).toBeVisible({ timeout: 10_000 });
  }
  async deposit(amount: string) {
    await this.depositInput.fill(amount);
    await this.depositButton.click();
    await expect(this.page.getByText(/depósito confirmado/i)).toBeVisible({ timeout: 30_000 });
  }
  async expectBalance(expected: string) {
    await expect(this.balanceDisplay).toHaveText(expected, { timeout: 15_000 });
  }
}
```

## Fixtures

Extend `test` to share setup/teardown. See `twoPlayers` fixture in the Duel Lifecycle section below.

```typescript
// tests/e2e/fixtures.ts — basic authenticated fixture
export const test = base.extend<{ authenticatedPage: Page }>({
  authenticatedPage: async ({ page }, use) => {
    await page.goto('/');
    const wallet = new WalletPage(page);
    await wallet.connectWallet();
    await use(page);
  },
});
export { expect } from '@playwright/test';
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

## Network Mocking, Visual Regression, and Accessibility

```typescript
// Mock API error — use page.route() (v1.54+: regex for query params)
await page.route(/\/api\/duels/, (route) =>
  route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Server error"}' }),
);

// Mock slow network for loading states
await page.route(/\/api\//, async (route) => {
  await new Promise((r) => setTimeout(r, 2000));
  await route.continue();
});

// Visual regression
await expect(page).toHaveScreenshot('dashboard.png', { fullPage: true, maxDiffPixels: 100 });

// Accessibility — axe-core (page.accessibility removed in v1.57)
import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page }).analyze();
expect(results.violations).toEqual([]);
```

## Test Organization with test.step

Use `test.step` for complex multi-step flows — better HTML report output and failure localization. See full duel lifecycle test below for real-world usage.

### v1.63: Step params and subtitles

`test.step()` acepta `subtitle` y `params` para datos estructurados — aparecen en trace viewer y HTML report:

```typescript
// CryptoDuels — duel lifecycle con params estructurados
await test.step('Deposit USDC', async () => {
  await playerA.wallet.deposit('10.00');
}, { subtitle: 'Player A', params: { tier: '1 USDC', token: 'USDC' } });

await test.step('VRF resolution', async () => {
  await duelA.waitForResult();
}, { subtitle: `seed: ${mockSeed}`, params: { mockVrf: true, timeout: '5s' } });
```

Reporters reciben `testStep.subtitle` y `testStep.params`. Playwright API steps reportan locator y arguments automáticamente. Ambos se renderizan junto al step title en trace viewer y HTML report.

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

- Semantic locators: `getByRole` > `getByLabel` > `getByText` > `getByTestId` — nunca CSS crudo
- **v1.63**: `locator.visible()` en lugar de `:visible` CSS — filter explícito de visibilidad
- **v1.63**: `page.frameLocator()` sin selector para Tanto Widget iframe — no hardcodear src
- Web-first assertions (`expect(locator).toBeVisible()`) — auto-retry, eliminan flakiness
- Page Object Model: cada página como clase; los tests solo llaman métodos de alto nivel
- Tests independientes: no shared state; cada fixture crea y destruye sus propios datos
- Sin `waitForTimeout()` fijo: usar `expect()` con timeout o `waitForResponse`
- **v1.63**: `test.step()` con `subtitle`/`params` en flujos multi-paso — structured data en HTML report
- **v1.63**: `lock` en tests con shared resource (MockVRFCoordinator) — nunca correr concurrente
- `page.route()` para APIs externas y RPC on-chain — **siempre fallback `route.continue()`**
- CI: `retries: 2`, `test.slow()` en lifecycle tests (30-60s legítimos), `forbidOnly: true`

## Changelog por Version (v1.49–v1.63)

| Version | Fecha | Highlights |
|---------|-------|------------|
| v1.49–v1.53 | Nov 2024 – Jun 2025 | `toMatchAriaSnapshot()`, `toContainClass()`, `failOnFlakyTests`, AI prompt en fallos, `locator.filter({ visible })`, `testProject.workers`, `locator.describe()` |
| v1.54 | Jul 2025 | Aria snapshot refs. **Breaking**: `page.route()` glob no soporta `?`/`[]` — usar regex |
| v1.55 | Ago 2025 | Codegen genera `toBeVisible()`, `testStepInfo.titlePath` |
| v1.56 | Nov 2025 | `page.consoleMessages()`, `page.pageErrors()`, `page.requests()` |
| v1.57 | Dic 2025 | Chrome for Testing, `webServer.wait` regex. **`page.accessibility` ELIMINADO** — usar axe |
| v1.58 | Ene 2026 | `playwright-cli` mode (token-efficient), Playwright Agents (planner/generator/healer) |
| v1.59 | Abr 2026 | `page.screencast` (overlays + streaming), `browser.bind()`, `--debug=cli`, `init-agents`, html `mergeFiles`. v1.59.1 fixea regresion Windows (codegen/--ui/show) |
| v1.60 | May 2026 | `tracing.startHar()`/`stopHar()` (HAR como tracing API + `await using`), `locator.drop()`, `test.abort()`, ARIA `boxes` para AI, `--test-list`/`--test-list-invert`. **BREAKING**: `Locator.ariaRef()`, `handle` en `exposeBinding()`, `logger` en `connect()`, `videosPath`/`videoSize` removed |
| v1.61 | Jun 2026 | WebAuthn passkeys (`browserContext.credentials`), WebStorage API (`page.localStorage`/`page.sessionStorage`), `apiResponse.securityDetails()`/`serverAddr()`, video modes (`on-all-retries`, `retain-on-first-failure`), `fullConfig.argv`, `fullConfig.failOnFlakyTests`, `testInfo.errors`, `-G` shorthand, HAR+trace WS requests. v1.61.1: Bug fixes (Expect.Extend, trace WS, Node 22.15+, pnpm ESM) |
| v1.62 | Jul 2026 | AbortSignal en operaciones/asseriones, WebP screenshots (`.webp` extension), `Reporter.preprocess()`, `testConfig.retryStrategy: 'isolated'`, `locator.waitForFunction()`, `apiResponse.timing()`, `credentials` en storage state, `scroll` option, `mergeFiles` reporter, `playwright-cli`, component testing estable con stories/galería |
| v1.62.1 | Jul 2026 | tsconfig "extends" bare specifier resolution fix, directory-form project references fix, accessibility snapshot button name fix, `page.evaluate()` branded type-checking fix, image-type actionable elements in snapshots |
| v1.63 | Sep 2026 | **Test locks** (`lock` en test/describe — cross-file parallelism control), **locate across frames** (sin selector), **`locator.visible()`** (reemplaza `:visible`), **step params/subtitle** (structured data en reports), **aria+screen snapshots** en traces, **`dialogclosed`** event, **Perfetto reporter**, `opfs` storage state, `httpCredentials` array, `testOptions.reducedMotion/forcedColors/contrast`, `--add-reporter`, `omitTags`, HTML report waterfall. **BREAKING**: Ubuntu 20.04 eliminado, `@playwright/experimental-ct-*` deprecado, Linux arm64 Chrome for Testing |

```typescript
// v1.54+ — page.route() glob breaking change
// ANTES (roto): await page.route('**/api/duels?id=*', handler);
await page.route(/\/api\/duels\?id=/, handler);

// v1.56+ — console/error snapshots
const errors = page.pageErrors();
const consoleErrors = page.consoleMessages().filter(m => m.type() === 'error');

// v1.57+ — accessibility (page.accessibility removed)
import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page }).analyze();

// v1.62+ — AbortSignal timeout en web-first assertions
// ⚠️ NO deshabilita el timeout por defecto — pasar timeout: 0 para deshabilitarlo
const signal = AbortSignal.timeout(5_000); // 5s custom timeout
await expect(page.getByRole('button', { name: 'Aceptar' }), { signal }).toBeEnabled();

// v1.62+ — AbortSignal en acciones (click, fill, etc.)
const controller = new AbortController();
setTimeout(() => controller.abort(), 3_000);
await page.getByRole('button', { name: 'Aceptar' }).click({ signal: controller.signal });

// v1.62+ — AbortSignal timeout en locators (cancela operacion larga)
const slow = page.getByTestId('on-chain-balance').locator('text=Loading', { timeoutSignal: AbortSignal.timeout(10_000) });

// v1.62+ — locator.waitForFunction() para esperar until element function returns truthy
// Ideal para Framer Motion animations donde AnimatePresence necesita un paint frame
// timeout: undefined = retry infinito (default), timeout: ms = max wait
await page.getByTestId('result-container').waitForFunction(
  (el) => el.textContent?.trim().length > 0,
  { timeout: 15_000 },
);

// v1.62+ — apiResponse.timing() para timing info de respuestas HTTP
const resp = await page.waitForResponse(/\/api\/duels/);
const timing = resp.timing(); // { dnsStart, dnsEnd, connectStart, connectEnd, sslEnd, sendStart, sendEnd, waitStart, waitEnd, receiveHeadersEnd }
console.log(`TTFB: ${timing.waitStart}ms`);

// v1.62+ — testConfig.retryStrategy: 'isolated'
// Reintentos al final en un solo worker — ideal para flaky tests VRF/duel lifecycle
// En playwright.config.ts:
// testConfig: { retryStrategy: 'isolated' }
// Significa: tras todas las workers terminar, si alggun test fallo, reintentarlo
// en un worker unico con maxRetries. No interfiere con test paralelos.

// v1.62+ — Reporter.preprocess() — marcar tests como skipped desde reporter
// (necesario para marcar tests como skipped basado en estado de infraestructura)
// En custom reporter: preprocess({ config, suite, testRun }) { testRun.skip(test) }

// v1.62+ — `scroll` option en acciones para Skip auto-scroll-into-view
await page.getByRole('button', { name: 'Guardar', scroll: 'none' });

// v1.62+ — `credentials` en storage state para persistir WebAuthn passkeys
const storageState = await context.storageState({ credentials: [] });

// v1.62+ — testConfig.retryStrategy: 'isolated' (playwright.config.ts)
// Reintentos al final en un worker unico — para flaky tests con VRF mock
// export default defineConfig({ retries: 2, retryStrategy: 'isolated' });

// v1.62+ — mergeFiles reporter option (playwright.config.ts)
// export default defineConfig({ reporter: [['html', { mergeFiles: true }]] });
```

### v1.62 highlights aplicables a CryptoDuels

- **AbortSignal** — timeout programatico en assertions on-chain y operaciones largas. `AbortSignal.timeout(ms)` permite cancelar mientras la assertion sigue retrying. **NO deshabilita el timeout por defecto** — pasar `timeout: 0` para deshabilitarlo. Ideal para wallet modals donde el user puede cerrar a mitad.
- **WebP screenshots** — snapshots visuales con `.webp` como extension del nombre (misma API `toHaveScreenshot()`). `page.screenshot()` acepta `type: 'webp'` con calidad configurable (100=lossless). Reduce storage CI ~40-60%.
- **`locator.waitForFunction()`** — espera hasta que una funcion sobre el elemento retorne truthy. Reemplazo directo de `waitForTimeout()` para Framer Motion (AnimatePresence necesita un paint frame). `timeout: undefined` = retry infinito.
- **`testConfig.retryStrategy: 'isolated'`** — retries al final en un worker, no distribuidos. Para `duel-lifecycle` con VRF mock timing variable: evita que 2 retries compitan por el mismo VRF mock.
- **`apiResponse.timing()`** — perf testing de APIroutes. Medir TTFB del worker WS endpoint y on-chain cache layer.
- **`playwright-cli` y `npx playwright mcp`** — CLI y MCP bundled. `--debug=cli` permite que un agente agente ataque tests fallidos. `playwright-cli attach sessionId` para debugging interactivo.
- **Component testing estable** — stories/galería reemplaza `@playwright/experimental-ct-react`. El gallery es una pagina servida por el dev server del proyecto. Cada named export en `*.story.tsx` es un story. `mount()`, `component.update()`, `component.unmount()`. Ver Component Testing section abajo.
- **`scroll` option** — `scroll: 'none'` en acciones para Skip auto-scroll-into-view de Playwright.
- **`credentials` en storage state** — persistir WebAuthn passkeys entre contextos (para tests de Waypoint/SIWE flow).
- **`mergeFiles` reporter option** — grupo de archivos en HTML report desde config: `reporter: [['html', { mergeFiles: true }]]`.

### v1.63 highlights aplicables a CryptoDuels

- **Test locks** — `test('...', { lock: 'mock-vrf' }, ...)` impide que tests que acceden al mismo MockVRFCoordinator corran concurrentemente. Reemplaza la complejidad de configurar `workers: 1` o `test.describe.serial()` para duel-lifecycle. Un test puede holding múltiples locks; `test.describe()` acepta `lock` para todo el grupo. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **Cross-frame locate** — `page.frameLocator().getByRole('button')` localiza en cualquier frame sin selector. Para Tanto Widget iframe modal: approve USDC sin conocer el `src` exacto del iframe. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **`locator.visible()`** — reemplaza `:visible` CSS pseudo-class. Para Framer Motion AnimatePresence transitions donde elementos se ocultan/muestran. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **Step params/subtitle** — `test.step('Login', async () => {}, { subtitle: 'as admin', params: { user: 'admin' } })`. Datos estructurados en HTML report y trace viewer — ideal para documentar tier, seed VRF, player ID en duel lifecycle. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **Aria + screen snapshots en traces** — `trace: { snapshots: { dom: true, aria: true, screen: true } }` + `locator.ariaSnapshotJSON()`. Display Aria mode en trace viewer muestra screenshot lado a lado con aria snapshot. Para debugging de a11y en wallet flows. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **`dialogclosed` event** — `page.on('dialogclosed')` se emite cuando un dialog JS es aceptado, dismissado o cerrado. Para wallet confirmation dialogs. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **Perfetto reporter** — `reporter: [['perfetto']]` escribe Trace Event Format para `ui.perfetto.dev` o `chrome://tracing`. Timeline con lane por worker — útil para diagnosticar duel-lifecycle latency (VRF mock timing, WS round-trips). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **HTML report waterfall** — duration waterfall junto a test steps en HTML report. Para identificar que fase del duel lifecycle es más lenta. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **`opfs` storage state** — `context.storageState({ opfs: true })` persiste origin private file system. Para tests que necesitan persistir datos de cache offline entre contextos. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **`testOptions.reducedMotion/forcedColors/contrast`** — configure globalmente en `playwright.config.ts` para testing de accesibilidad. CryptoDuels: `reducedMotion: 'reduce'` para validar que duel animations respetan `prefers-reduced-motion`. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0
- **`--add-reporter`** — append reporter sin reemplazar los configurados. CI: `npx playwright test --add-reporter=perfetto` para agregar trace temporal sin modificar config. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0

### v1.63 breaking changes

- **Ubuntu 20.04 eliminado** — CI pipelines deben usar Ubuntu 22.04+.
- **`@playwright/experimental-ct-*` deprecado** — migrar a stories model de v1.62 (ya cubierto arriba).
- **Linux arm64 Chrome for Testing** — misma build de Chromium que otras plataformas.

## Component Testing (v1.62 estable)

> Playwright component testing se estabilizo en v1.62 reemplazando `@playwright/experimental-ct-*`. Modelo **stories/galería**: un gallery page servido por el dev server del proyecto expone `window.mount({ story, props })` y `window.unmount()`. Cada named export en `*.story.tsx` es un story. `@playwright/test` incluye `fixtures.mount()` como fixture integrado.

### Configuracion

```typescript
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  projects: [
    {
      name: 'components',
      testDir: './tests/components',
      testMatch: '**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:5173/playwright/gallery/index.html',
        serviceWorkers: 'block',
        reuseContext: true, // speedup: reusa browser context entre tests
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/playwright/gallery/index.html',
    reuseExistingServer: !process.env.CI,
  },
});
```

### Escritura de Stories

Cada story es un named export que envuelve el componente en un escenario especifico (props hardcodeadas, mock data, providers). El story posee todo lo que el componente necesita — el test solo interactua y asierte.

```tsx
// src/components/GameResult.story.tsx
import { useState } from 'react';
import { GameResult } from './GameResult';

// Estado observable via input hidden (pattern record state for assertions)
export const AliceWins = () => {
  const [clicks, setClicks] = useState(0);
  return (
    <>
      <GameResult winner="alice" onRetry={() => setClicks(c => c + 1)} />
      <form hidden>
        <input data-testid="retry-count" readOnly value={String(clicks)} />
      </form>
    </>
  );
};

export const BobWins = () => <GameResult winner="bob" />;
export const Loading = () => <GameResult winner="alice" loading />;

// Con props tipadas desde el test
export const WithAmount = ({ amount = '1.00' }: { amount?: string }) => (
  <GameResult winner="alice" amount={amount} />
);
```

### Escritura de Tests

```tsx
// tests/components/game-result.spec.ts
import { test, expect } from '@playwright/test';

test('displays result for winner', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByText('¡Ganaste!')).toBeVisible();
});

test('records retry click', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await component.getByRole('button', { name: /reintentar/i }).click();
  await expect(component.getByTestId('retry-count')).toHaveValue('1');
});

// Props tipados por el story
test('renders with custom amount', async ({ mount }) => {
  const component = await mount('components/GameResult/WithAmount', { amount: '5.00' });
  await expect(component.getByText('5.00 USDC')).toBeVisible();
});

// update() para transiciones sin remount (state preservado)
test('changes result', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByText('¡Ganaste!')).toBeVisible();
  await component.update({ amount: '10.00' });
  await expect(component.getByText('10.00 USDC')).toBeVisible();
});

// multiple states + visual comparison
test('visual regression', async ({ mount }) => {
  await expect(await mount('components/GameResult/AliceWins'))
    .toHaveScreenshot('game-result-alice.webp');
  await expect(await mount('components/GameResult/BobWins'))
    .toHaveScreenshot('game-result-bob.webp');
});

// Network mocking (page.route ANTES de mount)
test('renders error state', async ({ page, mount }) => {
  await page.route('**/api/vrf', route => route.fulfill({ status: 500 }));
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByRole('alert')).toContainText('Error');
});
```

### Migracion de `@playwright/experimental-ct-*`

El modelo experimental compilaba JSX inline en el test y lo marshalleaba al browser. El nuevo modelo mueve el scenario a un story export que corre nativamente en el browser:

| experimental-ct-* | Nuevo modelo (stories/galería) |
|---|---|
| `mount(<Button onClick={spy} />)` | Story con estado observable via input hidden; test asierte `toHaveValue()` |
| `mount(<Button title="X" />)` | `mount('Button/Title', { title: 'X' })` (props serializables) |
| `component.update(<Button count={2} />)` | `component.update({ count: 2 })` |
| `beforeMount`/`afterMount` hooks | Body del gallery `window.mount()` o story decorators |
| `ctViteConfig`, `ctPort` | Gone — gallery corre via dev server propio del proyecto |

### Debugging

Abrir la URL del gallery en un browser y llamar `await window.mount({ story: 'components/GameResult/AliceWins' })` desde DevTools — eso es exactamente lo que `mount()` fixture hace. Un story desconocido o error de render rechazan `window.mount()`, que se surfacea como el `mount()` del test tirando con stack real.

## Full Duel Lifecycle E2E Test

> Detailed code, page objects, and troubleshooting: `references/duel-lifecycle-e2e.md`

### Test Scenario

Two browser contexts (Player A + Player B), each with a connected wallet, execute the full duel lifecycle: **deposit USDC -> join queue -> matchmaking -> VRF resolution -> result animation -> balance verification**. This is the single most critical E2E test for CryptoDuels — if this flow breaks, users cannot play.

### `twoPlayers` Fixture

```typescript
// tests/e2e/fixtures/two-players.ts
import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { WalletPage } from '../pages/WalletPage';
import { interceptWebSocket } from '../helpers/ws-interceptor';

type TwoPlayersFixture = {
  playerA: { context: BrowserContext; page: Page; wallet: WalletPage };
  playerB: { context: BrowserContext; page: Page; wallet: WalletPage };
};

export const test = base.extend<TwoPlayersFixture>({
  playerA: async ({ browser }, use) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await interceptWebSocket(page); // BEFORE page.goto
    await page.goto('/');
    const wallet = new WalletPage(page);
    await wallet.connectWallet();
    await use({ context, page, wallet });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await interceptWebSocket(page);
    await page.goto('/');
    const wallet = new WalletPage(page);
    await wallet.connectWallet();
    await use({ context, page, wallet });
    await context.close();
  },
});
export { expect } from '@playwright/test';
```

### The Test (condensed — full version in `references/duel-lifecycle-e2e.md`)

```typescript
// tests/e2e/duel-lifecycle.spec.ts
import { test, expect } from './fixtures/two-players';
import { DuelPage } from './pages/DuelPage';
import { assertDuelWSProtocol } from './helpers/ws-interceptor';

test('full duel lifecycle: deposit -> queue -> match -> VRF -> result -> balance',
  { lock: 'mock-vrf' },  // v1.63: prevents concurrent access to MockVRFCoordinator
  async ({ playerA, playerB }) => {
    // 1. Both deposit USDC
    await test.step('Deposit USDC', async () => {
      await Promise.all([playerA.wallet.deposit('10.00'), playerB.wallet.deposit('10.00')]);
      await Promise.all([playerA.wallet.expectBalance('10.00'), playerB.wallet.expectBalance('10.00')]);
    }, { subtitle: 'Both players', params: { amount: '10.00', token: 'USDC' } });  // v1.63: structured data

    const duelA = new DuelPage(playerA.page);
    const duelB = new DuelPage(playerB.page);

    // 2. Select same game + tier, join queue
    await test.step('Join queue and match', async () => {
      for (const d of [duelA, duelB]) { await d.selectGame('Cara o cruz'); await d.selectTier('1 USDC'); }
      await Promise.all([duelA.joinQueue(), duelB.joinQueue()]);
      await Promise.all([duelA.waitForMatch(), duelB.waitForMatch()]);
    }, { subtitle: 'Cara o cruz / 1 USDC', params: { game: 'coinflip', tier: '1000000' } });  // v1.63

    // 3. VRF resolution + result animation
    await test.step('VRF resolution and result', async () => {
      await Promise.all([duelA.waitForResult(), duelB.waitForResult()]);
      const results = await Promise.all([duelA.getResult(), duelB.getResult()]);
      expect(results).toContainEqual(expect.stringMatching(/ganaste/i));
      expect(results).toContainEqual(expect.stringMatching(/perdiste/i));
    }, { subtitle: 'MockVRFCoordinator', params: { mockVrf: true } });  // v1.63

    // 4. Balance verification (winner ~+0.96, loser -1, total = 20 - 0.04 fee)
    await test.step('Balance verification', async () => {
      const [balA, balB] = await Promise.all([playerA.wallet.getBalance(), playerB.wallet.getBalance()]);
      expect(parseFloat(balA) + parseFloat(balB)).toBeCloseTo(20 - 0.04, 2);
    }, { subtitle: 'Fee invariant check', params: { expectedTotal: '19.96' } });  // v1.63

    // 5. WS protocol correctness
    await test.step('WebSocket protocol', async () => {
      const msgs = await playerA.page.evaluate(() => (window as any).__wsMessages);
      await assertDuelWSProtocol(msgs);
    });
  },
);
```

### VRF Mock Strategy for Test Environments

Real Ronin VRF has unpredictable timing (3-12s). For E2E, deploy a **MockVRFCoordinator** that:

1. Accepts `requestRandomSeed()` with same interface as Ronin VRF
2. Immediately calls `_fulfillRandomSeed(reqId, deterministicSeed)` on the consumer — no block delay
3. Uses `keccak256(reqId, configuredSeed)` for deterministic but varied results
4. Exposes `setSeed(uint256)` to control outcomes per test scenario

```solidity
// Key function — immediate callback, no waiting
function requestRandomSeed(address callbackContract, uint256) external payable returns (bytes32) {
    bytes32 reqId = keccak256(abi.encodePacked(block.number, msg.sender, deterministicSeed));
    uint256 seed = uint256(keccak256(abi.encodePacked(reqId, deterministicSeed)));
    IVRFConsumer(callbackContract)._fulfillRandomSeed(reqId, seed);
    return reqId;
}
```

Deploy with: `E2E_VRF_MOCK=true npx hardhat deploy --network saigon --tags mock-vrf`

### WebSocket Test Helpers

Inject a WS interceptor **before** `page.goto()` via `page.addInitScript()`. It hooks the native `WebSocket` constructor to capture all sent/received messages with timestamps. Then assert the expected protocol sequence:

```
sent: join_queue -> received: matched -> received: vrf_result -> received: duel_resolved
```

See `references/duel-lifecycle-e2e.md` for full `interceptWebSocket()` and `assertDuelWSProtocol()` implementations.

### Assertions at Each Phase

| Phase | Assertion | Timeout |
|-------|-----------|---------|
| Wallet connect | `wallet-connected` testId visible | 10s |
| Deposit | Toast "depósito confirmado" visible, balance updated | 30s (on-chain tx) |
| Join queue | Matchmaking spinner visible | 2s |
| Matchmaking | "Oponente encontrado" text visible | 15s |
| VRF result | Result animation visible, result text appears | 20s (testnet VRF) |
| Balance | Winner ~+0.96 USDC, loser -1 USDC | 15s |
| WS protocol | 4 messages in chronological order | Instant (post-hoc) |

### Timeout Strategy

- **Never use `waitForTimeout()`** — always web-first assertions with explicit timeout param
- VRF on testnet: **20s**. With MockVRF: **5s**. Configure via `E2E_CONFIG.VRF_TIMEOUT`
- On-chain tx confirmation: **30s** (Ronin ~3s blocks, but can vary)
- Use `test.slow()` for the lifecycle test in CI — it legitimately takes 30-60s

### Anti-patterns

| Anti-pattern | Why it fails | Correct approach |
|--------------|-------------|-----------------|
| Testing steps in isolation | Misses state transitions between phases | Full lifecycle in one `test()` with `test.step()` |
| Single browser context for both players | Same wallet = same player | Separate `browser.newContext()` per player |
| `waitForTimeout(6000)` for VRF | Flaky — VRF timing varies | `expect(resultAnimation).toBeVisible({ timeout: 20_000 })` |
| Asserting exact balance amounts | Fee calculation may change | `toBeCloseTo()` with tolerance, or check relative change |
| Intercepting WS after page load | Misses the initial connection messages | `interceptWebSocket(page)` BEFORE `page.goto()` |
| **v1.63**: Multiple tests sharing MockVRFCoordinator without lock | Concurrent access corrupts VRF state | `test('...', { lock: 'mock-vrf' }, ...)` en todos los tests que lo usen |


## Wallet E2E & Accesibilidad (CryptoDuels)

> Patrones de wallet mock (Tanto Widget custom provider via `page.addInitScript`, Synpress vs wallet-mock tabla, iOS Safari `min-h-[100dvh]` webkit check, reduced motion `page.emulateMedia`): `references/anti-flaky-patterns-2026.md § Wallet E2E`
> **NOTA FP**: El callback `use` de Playwright fixtures NO es el hook `use()` de React 19 — son conceptos distintos. Ver `react-doctor` skill si hay confusión.

### v1.63: dialogclosed event para wallet dialogs

```typescript
// Escuchar cuando un dialog de wallet es cerrado (approve/reject)
page.on('dialogclosed', (dialog) => {
  // dialog.type() = 'confirm' | 'alert' | 'prompt' | 'beforeunload'
  // dialog.message() = texto del dialog
  // dialog.defaultValue() = valor por defecto (solo prompt)
  console.log(`Wallet dialog closed: ${dialog.type()} - ${dialog.message()}`);
});

// CryptoDuels: Tanto Widget abre dialog para approve USDC
// Usar dialogclosed para detectar cuando el user cierra sin approbar
await page.getByRole('button', { name: 'Approve' }).click();
await expect(page.getByText('Depósito confirmado')).toBeVisible({ timeout: 30_000 });
```

## Anti-Flaky Patterns 2026 (resumen)

> Detalle completo + ejemplos de CryptoDuels (mock RPC viem, screencast con overlays, browser.bind, HAR, wallet mocks, iOS Safari): `references/anti-flaky-patterns-2026.md`

| Patron 2026 | Por que importa | One-liner |
|-------------|-----------------|-----------|
| **v1.63 Test locks** | MockVRFCoordinator es shared resource — 2 tests concurrently lo rompen | `test('duel A', { lock: 'mock-vrf' }, async () => {...})` |
| Regla del 5-10 | Test que pasa 1 vez NO es estable | `npx playwright test x.spec.ts --repeat-each=10 --max-failures=1` |
| `trace: 'on-first-retry'` (solo duel-lifecycle) | `on-all-retries` solo recomendado en `duel-lifecycle.spec.ts` y `withdraw.spec.ts` (VRF + on-chain reads). Resto: `on-first-retry` para reducir storage CI |
| Fixtures JSON versionados | Mock + codigo en el mismo PR cuando cambia API | Externos al test, NO inline |
| `route.continue()` fallback | Unmatched request cuelga 30s sin error util | SIEMPRE: `if (...) fulfill else continue` |
| `serviceWorkers: 'block'` | Serwist (PWA CryptoDuels) intercepta antes que `page.route()` | `browser.newContext({ serviceWorkers: 'block' })` |
| HAR files | Escenarios complejos WS + REST | `page.routeFromHAR('./recordings/x.har')` |
| Mock drift monitor | Mocks divergen del chain real con el tiempo | 1 vez/semana correr subset E2E contra Saigon |

### v1.59 highlights aplicables a CryptoDuels

- `npx playwright test duel-lifecycle --debug=cli` — agente Claude Code ataca tests fallidos
- `npx playwright init-agents --loop=claude` — genera agent files para Claude
- `page.screencast.start()` + `showOverlay({ html })` — video receipts con chapter titles para PRs del flow connect→deposit→duel→withdraw
- `browser.bind('session-name')` — multi-agente debugging compartiendo el mismo navegador

### CryptoDuels — Reglas no-tx en CI (CRITICO)

1. **NEVER** correr E2E contra mainnet Ronin. Solo Saigon o mock RPC (`tests/e2e/fixtures/ronin-rpc.ts`).
2. **NEVER** wallets con fondos reales en CI. Generar ephemeras desde seed conocido.
3. **MockVRFCoordinator** desplegado en Saigon es la unica forma sana del flujo completo (real VRF: 3-12s rompe CI).
4. **WS interceptor antes de `page.goto()`** + `serviceWorkers: 'block'` — Serwist precachea y rompe la 1ra conexion WS.
5. **trace `on-all-retries` solo** en flujos con VRF + on-chain reads. Resto: `on-first-retry`.
6. **`retryStrategy: 'isolated'`** en `testConfig` para `duel-lifecycle` — retries VRF en un worker unico, no compiten por mock.
7. **WebP screenshots** — usar `.webp` como extension del nombre en `toHaveScreenshot()` para reducir CI storage. Misma API, 40-60% menos disk. `page.screenshot()` acepta `type: 'webp'` con calidad configurable.
8. **`locator.waitForFunction()`** en lugar de `waitForTimeout()` para Framer Motion animations — esperar paint frame, no delay arbitrario.
9. **AbortSignal en assertions on-chain** — timeout programatico para wallet modals donde el user puede cerrar. `AbortSignal.timeout(5_000)` permite cancelar mientras sigue retrying. ⚠️ NO deshabilita el timeout por defecto — pasar `timeout: 0` para deshabilitarlo.
10. **v1.63: Test locks** — todos los tests que acceden a MockVRFCoordinator deben declarar `{ lock: 'mock-vrf' }` para prevenir acceso concurrente. `test.describe()` acepta `lock` para grupos enteros.
