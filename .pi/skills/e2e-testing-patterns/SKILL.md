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

> Proyecto usa `@playwright/test 1.65.0`. Verificado: 2026-11-10. Ultima estable: **v1.65.0** (2026-11-05). **v1.65.0**: `failures` reporter; `lock: '-exclusive-'` para test exclusivo; `test.skip()`/`test.fail()` solo con descripcion; `cdpSession.send()` con `timeout`/`signal`; BREAKING: acciones esperan `inert`, cookie matching RFC 6265, proxy credentials ocultas, texto no renderizado excluido de aria, CSS/SCSS imports vacios, sharded run falla con "No tests found". **v1.64.1**: Bug fixes patch. **v1.64.0**: WebMCP (`page.webmcp` / `frame.webmcp` — herramientas que la pagina registra para que un agente las ejecute; MCP expone `webmcp_<tool>`; opt-out `--no-webmcp`). Video recording: opcion `fps` custom + `style` CSS para decoraciones (REEMPLAZA `fontSize`, ahora DEPRECATO); cursor persiste en ultimo action point, VP9 en vez de VP8. `testProject.default` para definir proyectos sin ejecutarlos por defecto. **v1.63.0**: Test locks (`lock` option en `test()`/`test.describe()` — tests con mismo lock name nunca corren concurrentes cross-file/worker/project; reemplaza aislamiento complejo de workers para MockVRFCoordinator). Locate across frames sin selector (`page.frameLocator().getByRole('button')` — para Tanto Widget iframe modal). `locator.visible()` — replacement recomendado de `:visible` CSS. Step params/subtitle (`test.step('Login', async () => {}, { subtitle: 'as admin', params: { user: 'admin' } })` — structured data en trace viewer y HTML report). Aria + screen snapshots en traces (`trace: { snapshots: { dom: true, aria: true, screen: true } }` + `locator.ariaSnapshotJSON()`). `dialogclosed` event (`page.on('dialogclosed')` — para wallet dialogs). Perfetto reporter (Trace Event Format para `ui.perfetto.dev`). `opfs` en storage state. `httpCredentials` acepta array. `testOptions.reducedMotion/forcedColors/contrast`. `--add-reporter` (append sin reemplazar). `omitTags` para reporters. `npx playwright install --no-remove`. `npx playwright codegen --http-credentials`. HTML report duration waterfall. **BREAKING**: Ubuntu 20.04 eliminado; `@playwright/experimental-ct-*` packages deprecados (migrar a stories model de v1.62). Linux arm64 usa Chrome for Testing. **v1.62.1**: Bug fixes — `tsconfig "extends"` bare specifier, directory-form project references, accessibility snapshot button name fix, `page.evaluate()` branded type-checking. **v1.62.0**: AbortSignal, WebP screenshots, `Reporter.preprocess()`, `retryStrategy: 'isolated'`, `locator.waitForFunction()`, `apiResponse.timing()`, `credentials` en storage state, `scroll` option, `mergeFiles` reporter, `playwright-cli`, Playwright MCP bundleado, **component testing estable** (stories/galería). **v1.61.0**: WebAuthn passkeys, WebStorage API, `apiResponse.securityDetails()`/`serverAddr()`, video modes, `fullConfig.argv`, `testInfo.errors` AggregateError, `-G` shorthand, HAR+trace WS requests. **BREAKING v1.60**: `Locator.ariaRef()`, `handle` en `exposeBinding()`, `logger` en `connect()`, `videosPath`/`videoSize`. v1.60: `tracing.startHar()`/`stopHar()`, `locator.drop()`, `test.abort()`, ARIA `boxes`, `--test-list`. Direccion 2026: agentic workflows + AI-powered failure classification.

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
    // v1.64: testProject.default para definir sin ejecutar por defecto (e.g. mobile)
    // testProject({ name: 'Mobile Chrome', use: { ...devices['Pixel 7'] } });
  ],
});
```

E2E tests live in `tests/e2e/` with the `.spec.ts` extension. Run with `npx playwright test`.

> **v1.64 `testProject.default`** — Define un proyecto (e.g. mobile, accessibility) sin que se ejecute por defecto. Para CI que ejecuta `chromium` por defecto y mobile solo en `--project mobile`. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

> **v1.64 `video.fps` / `video.style`** — Recording con FPS custom y CSS decorations para decoracion de video (REEMPLAZA `fontSize`, ahora DEPRECATO). Para debug de animaciones de duelo en CI: grabar a 60fps y mostrar overlay con timestamps. Cursor persiste en ultimo action point. VP9 en vez de VP8. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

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
| v1.64 | Oct 2026 | **WebMCP** (`page.webmcp` / `frame.webmcp` — reg tools for agent execution; MCP `webmcp_<tool>`; opt-out `--no-webmcp`), **video recording** (`fps` custom + `style` CSS reemplaza `fontSize` DEPRECATO, cursor en ultimo action point, VP9), `testProject.default` (proyectos definidos sin ejecutar por default), **--shuffle** (orden aleatorio de tests para detectar dependencias de orden). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0 |
| v1.64.1 | Oct 2026 | Bug fixes patch release. Sin breaking changes ni features nuevas. |
| v1.65.0 | Nov 2026 | **`failures` reporter**, `lock: '-exclusive-'`, `test.skip()`/`test.fail()` solo con descripcion, `cdpSession.send()` con `timeout`/`signal`. **BREAKING**: acciones esperan `inert`, cookie matching RFC 6265, proxy credentials ocultas, texto no renderizado excluido de aria, CSS/SCSS imports vacios, sharded run fail-closed, class fields respect `useDefineForClassFields`. |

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
- **`fontSize` deprecado en `video` config** — reemplazado por `style` CSS. Para animaciones de duelo con timestamp overlay en videos de debug. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **`--add-reporter`** — append reporter sin reemplazar los configurados. CI: `npx playwright test --add-reporter=perfetto` para agregar trace temporal sin modificar config. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.63.0

### v1.65 highlights

- **`failures` reporter** — `reporter: [['failures']]` imprime solo fallos y retries, no el reporte completo. Para CI donde el output debe ser conciso y solo mostrar que fallo. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **`lock: '-exclusive-'`** — Nuevo string `'-exclusive-'` para test exclusivo sin otros concurrentes, complementa los locks con nombre (v1.63+). Para secciones criticas como duel-lifecycle con MockVRF. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **`test.skip()` / `test.fail()` solo con descripcion** — Ya no requieren function body. `test.skip('reason')` valido. Sintaxis mas limpia para skip declarativo. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **`cdpSession.send()` con `timeout`/`signal`** — CDP commands ahora soportan `timeout` y `AbortSignal`. Para Chrome DevTools Protocol operations largas sin bloquear. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Shard run fail-closed** — Si ningun shard tiene tests, falla con "No tests found" en vez de pasar en silencio. Para CI que corre shards: deteccion inmediata de problemas de filtrado. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0

### v1.65 breaking changes (7 cambios)

- **Acciones esperan `inert`** — `locator.click()` ahora espera el atributo `inert` antes de proceder. Si un elemento tiene `inert` y el test intenta clickar, timeout en vez de error immediato. **CryptoDuels**: elementos con `aria-disabled="true"` pueden tener `inert` — verificar que locator no intente clickar sin verificar `toBeDisabled()` primero. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Cookie matching RFC 6265** — Host-only cookies ya no se envian a subdominios. Compliance con RFC 6265 seccion 5.1.4. **CryptoDuels**: si hay tests con `baseURL` en subdominio y cookies host-only, actualizar configuracion de cookies. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Proxy credentials ocultas** — Credentials de proxy ya no se envian a websites. Mejora de seguridad. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Texto no renderizado excluido de aria** — Textos ocultos por `display:none`, `visibility:hidden`, `aria-hidden="true"` ya no aparecen en aria snapshots ni accessible names. **CryptoDuels**: verificar que aria snapshots no incluyan elementos ocultos durante animaciones Framer Motion. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **CSS/SCSS imports en tests** — Ahora se cargan como modulos vacios (antes podian throw). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Sharded run fail-closed** — Si ningun shard tiene tests, falla con "No tests found". Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0
- **Class fields TypeScript** — `useDefineForClassFields` ahora se respeta al compilar tests TypeScript. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0

### v1.64 highlights


- **--shuffle** — Ejecuta tests en orden aleatorio para detectar dependencias de orden. CI: `npx playwright test --shuffle` para encontrar flakiness oculta por orden determinista. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **WebMCP** — La pagina registra "tools" via `page.webmcp` / `frame.webmcp` y Playwright los ejecuta como parte del test. El MCP server expone `webmcp_<tool>`. Opt-out con `--no-webmcp`. Para CryptoDuels: utiles para testear components que registran herramientas (e.g. game UI con acciones interactivas). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **Video recording mejorado** — Opcion `fps` para FPS custom + `style` CSS para decoraciones de video (REEMPLAZA `fontSize`, ahora DEPRECATO). Cursor persiste en ultimo action point. Codec VP9 en vez de VP8. Para CryptoDuels: grabar duel resolution animations a 60fps para debug granular en CI; usar `style` para overlay de timestamps con CSS, no con `fontSize`. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **`testProject.default`** — Define proyectos sin que se ejecuten por defecto. CryptoDuels: definir proyecto `Mobile Chrome` con `devices['Pixel 7']` sin ejecutar en CI por defecto, solo con `--project mobile`. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

### v1.63 breaking changes

- **Ubuntu 20.04 eliminado** — CI pipelines deben usar Ubuntu 22.04+.
- **`@playwright/experimental-ct-*` deprecado** — migrar a stories model de v1.62 (ya cubierto arriba).
- **Linux arm64 Chrome for Testing** — misma build de Chromium que otras plataformas.

## Biome 2.6 — Test Linting Rules (2.6.2)

Biome 2.6.2 establecio 59 rules de nursery a stable, incluyendo reglas criticas para tests:

| Rule | Que valida | Severidad |
|------|------------|----------|
| `useExpect` | Usar `expect()` en vez de assertions manuales con if/throw | error |
| `noIdenticalTestTitle` | No repetir titulos de test en mismo describe | error |
| `noConditionalExpect` | No assertions dentro de conditionales sin espera | error |
| `noUnusedExpectingValues` | No ignore values de expect sin `.toBe()` | warn |
| `useValidTestTitle` | Titulos de test con formato valido | warn |
| `noTestPrefix` | No prefijo "test_" en nombres de test | warn |
| `useConsistentTestIt` | Consistencia: usar `test()` o `it()` en todo el proyecto | warn |
| `noSkippedTests` | No `test.skip()` sin razon en comentario | warn |
| `noFocusedTests` | No `test.only()` ni `describe.only()` | error |
| `noDuplicateTitle` | No duplicados de titulos en nested describes | error |

**CryptoDuels**: estas reglas se aplican via `biome check tests/` y CI `pnpm lint`. `noIdenticalTestTitle` y `noDuplicateTitle` previenen confusion en HTML report. `noConditionalExpect` previene falsos negativos donde assertion condicional nunca se ejecuta.

Fuente: https://github.com/biomejs/biome/releases/tag/v2.6.2

## Vitest 5.1 — Features relevantes para E2E

Vitest 5.1.0 introduce features utiles para testing integracion con E2E:

- **`--last-failed`** — Re-ejecuta solo tests que fallaron en la ultima corrida. Para CI fast-path: `pnpm test:run --last-failed`. Fuente: https://github.com/vitest-dev/vitest/releases/tag/v5.1.0
- **`--since-last-run`** — Similar pero detecta cambios en archivos y ejecuta tests asociados. Fuente: https://github.com/vitest-dev/vitest/releases/tag/v5.1.0
- **`vi.waitFor`/`vi.waitUntil` con `message` option** — Mensaje descriptivo en fallos. `vi.waitFor(() => ..., { message: 'Espera X' })`. Fuente: https://github.com/vitest-dev/vitest/releases/tag/v5.1.0
- **Fake timers para `node:timers` y `node:timers/promise`** — `vi.useFakeTimers()` ahora fakea timers modernos. Para tests de debounce/interval en worker integracion tests. Fuente: https://github.com/vitest-dev/vitest/releases/tag/v5.1.0

## Material de referencia

El contenido de profundidad de este documento vive en [`references/component-testing-v1-62-estable.md`](references/component-testing-v1-62-estable.md): Component Testing (v1.62 estable), Full Duel Lifecycle E2E Test, Wallet E2E & Accesibilidad (CryptoDuels), Anti-Flaky Patterns 2026 (resumen). Verificado: 2026-11-10.
