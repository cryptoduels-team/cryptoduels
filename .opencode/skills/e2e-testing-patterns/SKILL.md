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

> Proyecto usa `@playwright/test ^1.61.1`. Verificado: 2026-07-28. Ultima estable: **v1.62.0** (2026-07-24). **v1.62.0**: `AbortSignal` en operaciones y web-first assertions, WebP screenshots, `Reporter.preprocess()`, `testConfig.retryStrategy: 'isolated'`, `locator.waitForFunction()`, `apiResponse.timing()`, Playwright MCP bundleado (`npx playwright mcp`), component testing con `mount()`. **v1.61.0**: WebAuthn passkeys (`browserContext.credentials`), WebStorage API (`page.localStorage`/`page.sessionStorage`), `apiResponse.securityDetails()`/`serverAddr()`, video modes (`on-all-retries`, `retain-on-first-failure`, `retain-on-failure-and-retries`), `fullConfig.argv`, `fullConfig.failOnFlakyTests`, `testInfo.errors` AggregateError, `-G` shorthand, HAR+trace WS requests. **BREAKING v1.60**: `Locator.ariaRef()` removed, `handle` option removed from `exposeBinding()`, `logger` option removed from `connect()/connectOverCDP()`, `videosPath`/`videoSize` context options removed. v1.60: `tracing.startHar()`/`stopHar()`, `locator.drop()`, `test.abort()`, ARIA `boxes`, `--test-list`/`--test-list-invert`. Direccion 2026: agentic workflows + AI-powered failure classification.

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
- Web-first assertions (`expect(locator).toBeVisible()`) — auto-retry, eliminan flakiness
- Page Object Model: cada página como clase; los tests solo llaman métodos de alto nivel
- Tests independientes: no shared state; cada fixture crea y destruye sus propios datos
- Sin `waitForTimeout()` fijo: usar `expect()` con timeout o `waitForResponse`
- `test.step()` en flujos multi-paso: mejor output en HTML report y mejor localización de fallos
- `page.route()` para APIs externas y RPC on-chain — **siempre fallback `route.continue()`**
- CI: `retries: 2`, `test.slow()` en lifecycle tests (30-60s legítimos), `forbidOnly: true`

## Changelog por Version (v1.49–v1.59)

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
| v1.62 | Jul 2026 | `AbortSignal` en operaciones/asseriones, WebP screenshots, `Reporter.preprocess()`, `testConfig.retryStrategy: 'isolated'`, `locator.waitForFunction()`, `apiResponse.timing()`, `npx playwright mcp`, component testing `mount()` |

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
const signal = AbortSignal.timeout(5_000); // 5s custom timeout
await expect(page.getByRole('button', { name: 'Aceptar' })
  , { signal }).toBeEnabled();

// v1.62+ — AbortSignal timeout en locators (cancela operacion larga)
const slow = page.getByTestId('on-chain-balance').locator('text=Loading', { timeoutSignal: AbortSignal.timeout(10_000) });

// v1.62+ — WebP screenshots (mayor compresion, tamano ~40-60% menor)
await expect(page).toHaveScreenshot('dashboard.png', {
  format: 'webp', // new — same API, reduced disk usage
  maxDiffPixels: 100,
});

// v1.62+ — WebP en diff screenshots
await expect(page).toHaveScreenshot('duel-result.webp', { fullPage: true });

// v1.62+ — locator.waitForFunction() para esperar until element function returns truthy
// Ideal para Framer Motion animations donde AnimatePresence necesita un frame
await page.getByTestId('result-container').waitForFunction(
  (el) => el.textContent?.trim().length > 0,
  { timeout: 15_000 },
);

// v1.62+ — apiResponse.timing() para timing info de respuestas HTTP
const resp = await page.waitForResponse(/\/api\/duels/);
const timing = resp.timing(); // { dnsStart, dnsEnd, connectStart, connectEnd, sslEnd, sendStart, sendEnd, waitStart, waitEnd, receiveHeadersEnd }
console.log(`TTFB: ${timing.waitStart}ms`);

// v1.62+ — Component testing con mount() fixture
import { mount } from '@playwright/experimental-ctreact19';
test('game component renders result', async ({ mount }) => {
  const component = await mount(<GameResult winner="alice" />);
  await expect(component.getByText('¡Ganaste!')).toBeVisible();
});

// v1.62+ — testConfig.retryStrategy: 'isolated'
// Reintentos al final en un solo worker — ideal para flaky tests VRF/duel lifecycle
// En playwright.config.ts:
// testConfig: { retryStrategy: 'isolated' }
// Significa: tras todas las workers terminar, si alggun test fallo, reintentarlo
// en un worker unico con maxRetries. No interfiere con test paralelos.

// v1.62+ — Reporter.preprocess() — marcar tests como skipped desde reporter
// (necesario para marcar tests como skipped basado en estado de infraestructura)
// En custom reporter: preprocess(test) { if (!vrfMock) { test.skip = true } }
```

### v1.62 highlights aplicables a CryptoDuels

- **AbortSignal** —timeout custom en assertions de on-chain operations (VRF waits de 20s legítimos). `AbortSignal.timeout(ms)` reemplaza el `timeout` fijo de `expect()` con cancelacion programatica — mejor para tests wallet donde el user puede cerrar el modal a mitad.
- **WebP screenshots** —reducir tamaño de snapshots visuales en 40-60%. Ideal para CI storage y `duel-lifecycle` que toma screenshots en cada fase. Cambiar `toHaveScreenshot('x.png')` → `toHaveScreenshot('x.webp')` sin cambiar la API.
- **`locator.waitForFunction()`** —esperar until element function returns truthy. Directo reemplazo de `waitForTimeout()` para Framer Motion animations (AnimatePresence necesita un paint frame antes de poder asserir textContent).
- **`testConfig.retryStrategy: 'isolated'`** — retries al final en un worker, no distribuidos. Para `duel-lifecycle` que tiene VRF mock timing variable: evitar que 2 retries corran en paralelo en diferentes workers y compitan por el mismo VRF mock.
- **`apiResponse.timing()`** —perf testing de API routes. Medir TTFB del worker WS endpoint y on-chain cache layer.
- **`npx playwright mcp`** —bundled Playwright MCP server para interaccion con tests via MCP clients (Orca, Claude Code).
- **Component testing `mount()`** —Playwright component testing ahora official para React 19 con CT experimental. Complementa Vitest RTL tests (component mocking vs E2E integration).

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
  async ({ playerA, playerB }) => {
    // 1. Both deposit USDC
    await test.step('Deposit USDC', async () => {
      await Promise.all([playerA.wallet.deposit('10.00'), playerB.wallet.deposit('10.00')]);
      await Promise.all([playerA.wallet.expectBalance('10.00'), playerB.wallet.expectBalance('10.00')]);
    });

    const duelA = new DuelPage(playerA.page);
    const duelB = new DuelPage(playerB.page);

    // 2. Select same game + tier, join queue
    await test.step('Join queue and match', async () => {
      for (const d of [duelA, duelB]) { await d.selectGame('Cara o cruz'); await d.selectTier('1 USDC'); }
      await Promise.all([duelA.joinQueue(), duelB.joinQueue()]);
      await Promise.all([duelA.waitForMatch(), duelB.waitForMatch()]);
    });

    // 3. VRF resolution + result animation
    await test.step('VRF resolution and result', async () => {
      await Promise.all([duelA.waitForResult(), duelB.waitForResult()]);
      const results = await Promise.all([duelA.getResult(), duelB.getResult()]);
      expect(results).toContainEqual(expect.stringMatching(/ganaste/i));
      expect(results).toContainEqual(expect.stringMatching(/perdiste/i));
    });

    // 4. Balance verification (winner ~+0.96, loser -1, total = 20 - 0.04 fee)
    await test.step('Balance verification', async () => {
      const [balA, balB] = await Promise.all([playerA.wallet.getBalance(), playerB.wallet.getBalance()]);
      expect(parseFloat(balA) + parseFloat(balB)).toBeCloseTo(20 - 0.04, 2);
    });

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


## Wallet E2E & Accesibilidad (CryptoDuels)

> Patrones de wallet mock (Tanto Widget custom provider via `page.addInitScript`, Synpress vs wallet-mock tabla, iOS Safari `min-h-[100dvh]` webkit check, reduced motion `page.emulateMedia`): `references/anti-flaky-patterns-2026.md § Wallet E2E`
> **NOTA FP**: El callback `use` de Playwright fixtures NO es el hook `use()` de React 19 — son conceptos distintos. Ver `react-doctor` skill si hay confusión.

## Anti-Flaky Patterns 2026 (resumen)

> Detalle completo + ejemplos de CryptoDuels (mock RPC viem, screencast con overlays, browser.bind, HAR, wallet mocks, iOS Safari): `references/anti-flaky-patterns-2026.md`

| Patron 2026 | Por que importa | One-liner |
|-------------|-----------------|-----------|
| Regla del 5-10 | Test que pasa 1 vez NO es estable | `npx playwright test x.spec.ts --repeat-each=10 --max-failures=1` |
| `trace: 'on-all-retries'` (nuevo) | `on-first-retry` solo guarda 1 — no podes comparar passing vs failing | Usar SOLO en `duel-lifecycle.spec.ts` y `withdraw.spec.ts`. Resto: `on-first-retry` |
| Fixtures JSON versionados | Mock + codigo en el mismo PR cuando cambia API | Externos al test, NO inline |
| `route.continue()` fallback | Unmatched request cuelga 30s sin error util | SIEMPRE: `if (...) fulfill else continue` |
| `serviceWorkers: 'block'` | Serwist (PWA Crypto­Duels) intercepta antes que `page.route()` | `browser.newContext({ serviceWorkers: 'block' })` |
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
7. **WebP screenshots** —usar `format: 'webp'` en `toHaveScreenshot()` para reducir CI storage. Misma API, 40-60% menos disk.
8. **`locator.waitForFunction()`** en lugar de `waitForTimeout()` para Framer Motion animations —esperar paint frame, no delay arbitrario.
9. **AbortSignal en assertions on-chain** —timeout programatico para wallet modals que el user puede cerrar. `AbortSignal.timeout(5_000)` reemplaza `timeout: 5000` fijo.
