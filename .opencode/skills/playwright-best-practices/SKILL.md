---
name: playwright-best-practices
description: "Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI. Incluye decision agent-browser vs Playwright (director prefiere agent-browser para QA visual), POM, CI/CD, flaky tests, accesibilidad, Synpress para MetaMask real, y features v1.59–v1.62 (AbortSignal, WebP screenshots, isolated retries, waitForFunction, scroll option, test.abort, locator.drop, tracing startHar, component testing, agent-browser a11y, Playwright MCP, tsconfig fixes)."
license: MIT
metadata:
  author: currents.dev (adaptado para CryptoDuels)
  version: "2.5"
  stack: "Next.js 16.2, React 19, pnpm, Vitest (unit), Playwright (E2E)"
  related_skills:
    - e2e-testing-patterns
    - qa-visual
    - agent-browser
    - frontend-web3
    - siwe-authentication
  last_verified: "2026-08-04"
scope: frontend
auto_invoke:
  - "Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI"
---

> Verificado: 2026-08-04. Playwright **1.62.1** (ultima estable, 2026-07-30). **v1.62.1 bugfixes**: `tsconfig extends` bare specifier regression (fatal en pnpm workspaces) [#41989](https://github.com/microsoft/playwright/issues/41989), directory-form project references regression [#41998](https://github.com/microsoft/playwright/issues/41998), a11y snapshot drops button name con aria-hidden SVG [#41985](https://github.com/microsoft/playwright/issues/41985), image-type actionable elements missing in snapshot [#42013](https://github.com/microsoft/playwright/issues/42013). 1.62 (Jul 2026): **AbortSignal** en operaciones y web-first assertions (`page.addEventListener.click({ signal })`), **WebP screenshots** (formato en `toHaveScreenshot` y standalone), `testConfig.retryStrategy: 'isolated'` (retries secuencial al final para flaky VRF/duel), `locator.waitForFunction()` (esperar element function truthy — ideal para Framer Motion animations), `Reporter.preprocess()` (skip tests desde reporter), `apiResponse.timing()` (timing info), `scroll` option en acciones (skip auto scroll-into-view), functions como `page.evaluate()` y `page.addInitScript()` args, `test.abort()` (abortar test desde fixture/route handler), `locator.drop()` (upload zones con DataTransfer), `tracing.startHar()`/`tracing.stopHar()` (HAR recording como tracing API), [component testing](https://playwright.dev/docs/test-components) con stories (`mount()`), Playwright MCP bundleado (`npx playwright playwright mcp`), [Playwright Test Agents](https://playwright.dev/docs/test-agents) (`npx playwright init-agents --loop=claude`), `credentials` storage state para persistir virtual WebAuthn passkeys, `-G` shorthand `--grep-invert`, `mergeFiles` reporter option. agent-browser **0.33.0**: `agent-browser a11y [url]` — axe-core WCAG audits nativos. 0.32.0: domain allowlists WebRTC. 0.32.4: `find role` implicit ARIA roles. 1.61 (Jun 2026): WebAuthn passkeys (`browserContext.credentials`), WebStorage API (`page.localStorage`/`page.sessionStorage`), `apiResponse.securityDetails()`/`serverAddr()`, video modes, `fullConfig.argv`, [HAR+trace WS](https://playwright.dev/docs/test-retries). 1.60 (May 2026): **Breaking** — removed `Locator.ariaRef()`, `handle` option en `exposeBinding`, `logger` option en `connect`/`connectOverCDP`, `videosPath`/`videoSize` context options, [aria snapshots](https://playwright.dev/docs/aria-snapshots) mejora, [`test.abort()`](https://playwright.dev/docs/api/class-test#test-abort), [`locator.drop()`](https://playwright.dev/docs/api/class-locator#locator-drop), [tracing HAR](https://playwright.dev/docs/api/class-tracing#tracing-start-har). 1.59 (Apr 2026): Screencast API (`page.screencast`), `browser.bind()`, [CLI debugger](https://playwright.dev/docs/debug#debugger-for-agents) (`--debug=cli`), async disposables, [CLI trace analysis](https://playwright.dev/docs/debug#cli-trace-analysis) (`npx playwright trace`), [await using](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Symbol/asyncDispose), aria snapshots (`page.ariaSnapshot()`), [`page.pickLocator()`](https://playwright.dev/docs/api/class-page#page-pick-locator), [`locator.normalize()`](https://playwright.dev/docs/api/class-locator#locator-normalize), [page/consoleMessages](https://playwright.dev/docs/api/class-page#page-console-messages), [setStorageState](https://playwright.dev/docs/api/class-browsercontext#browser-context-set-storage-state) clears IndexedDB. 1.58: Timeline/Speedboard, `isLocal` CDP, `failOnFlakyTests`, `toContainClass`. 1.57: Chrome for Testing. **Deprecados**: `page.type()` → `locator.fill()`. **Breaking 1.60**: dropped `ariaRef()`, `handle`, `logger`, `videosPath`/`videoSize`. **Decisión director**: agent-browser preferido para QA visual ad-hoc; Playwright reservado a tests reproducibles automatizados.

# Playwright Best Practices — CryptoDuels

## Contexto CryptoDuels

CryptoDuels es una plataforma de duelos P2P en Ronin. El frontend es Next.js 16.2 (App Router) + React 19 + Tailwind v4 + shadcn/ui. La autenticacion usa SIWE (EIP-4361), NO username/password. Los flujos criticos involucran wallet connection, USDC deposit/withdraw, matchmaking WebSocket, y resolucion VRF on-chain.

### Herramientas de testing

| Herramienta | Uso |
|-------------|-----|
| **Vitest** | Tests unitarios y de componentes (React Testing Library) |
| **Playwright** | Tests E2E estructurados, CI/CD, regression, multi-browser |
| **agent-browser** | QA visual interactivo, smoke checks, responsive, capturas ad-hoc |

### Cuando usar agent-browser vs Playwright

> **DECISION DEL DIRECTOR (preferencia activa)**: para CUALQUIER QA visual, smoke check, o verificacion ad-hoc, usar **agent-browser** (CDP 9222) por defecto. Playwright SOLO para tests reproducibles que deban correr en CI/CD. NEVER abrir nuevas ventanas Playwright para QA visual ni instanciar browsers ad-hoc — siempre reusar la sesion CDP del agent-browser.

| Escenario | Herramienta | Por que |
|-----------|-------------|---------|
| Verificar visualmente un cambio de UI | **agent-browser** | Feedback inmediato via CDP, sin escribir test |
| Smoke test rapido en dev | **agent-browser** | Mas rapido que escribir un spec completo |
| Responsive check (mobile/tablet) | **agent-browser** | Resize + screenshot interactivo |
| Captura de pantalla para documentacion | **agent-browser** | Output visual directo |
| Inspeccionar wallet UI / Tanto Widget | **agent-browser** | Ver el estado real del modal, conexion |
| Verificar layouts shadcn/ui | **agent-browser** | Inspector visual sin recompilar tests |
| Test E2E que debe correr en CI | Playwright | Reproducible, headless, paralelo |
| Regression test permanente | Playwright | Se commitea, corre en cada PR |
| Test multi-usuario (2 jugadores en duelo) | Playwright | Multiples browser contexts controlados |
| Flujo completo connect -> deposit -> duel -> withdraw | Playwright | Assertions tipadas, retry automatico |
| Accesibilidad automatizada (axe-core) | Playwright — O bien `agent-browser a11y [url]` (v0.33+ — mas rapido para auditorias ad-hoc) |
| Visual regression con snapshots | Playwright | toHaveScreenshot() con threshold |
| Performance budgets / Web Vitals | Playwright | Lighthouse integration en CI |
| Tests con MetaMask real (no mock) | Playwright + Synpress | Caching de wallet, popups reales |

**Regla general**: agent-browser para exploracion y QA visual ad-hoc (DEFAULT). Playwright SOLO para tests que deben ser reproducibles y automatizados en CI.

---

## Principios generales Playwright

### Jerarquía de locators (prioridad obligatoria)

Elegir siempre el locator más alto posible en esta jerarquía. Los de más arriba son resilientes a refactors de DOM; los de más abajo se rompen con cualquier cambio de estructura.

| Prioridad | Locator | Cuándo usarlo |
|-----------|---------|---------------|
| 1 | `getByRole('button', { name: /buscar duelo/i })` | Elementos interactivos — botones, links, inputs |
| 2 | `getByLabel(/cantidad usdc/i)` | Campos de formulario con `<label>` |
| 3 | `getByText(/duelo confirmado/i)` | Contenido estático y aserciones de resultado |
| 4 | `getByTestId('vault-balance')` | Elementos sin role/label semánticos |
| 5 | CSS / XPath | Solo DOM legacy o último recurso — justificar en comentario |

```typescript
// CORRECTO — resiliente a cambios CSS
await page.getByRole('button', { name: /conectar billetera/i }).click();

// INCORRECTO — se rompe si cambia clase o estructura
await page.locator('.btn-primary.wallet-connect').click();
```

> Los nombres accesibles deben coincidir con el idioma de la UI: español de España. Usar `name: /conectar/i`, no `name: /connect/i`.

### Web-first assertions (evitan waitForTimeout)

Las aserciones `expect(locator).to*()` tienen auto-retry incorporado. **Nunca usar `waitForTimeout`** — es una señal de test frágil.

```typescript
// CORRECTO — auto-retry hasta timeout de la config
await expect(page.getByText(/balance actualizado/i)).toBeVisible();
await expect(page.getByTestId('vault-balance')).toContainText('10.00');

// INCORRECTO — wait fijo que causa flakiness
await page.waitForTimeout(2000);
expect(await page.textContent('[data-testid="vault-balance"]')).toBe('10.00');
```

### Trace viewer en CI (obligatorio)

```typescript
// playwright.config.ts
export default defineConfig({
  retries: process.env.CI ? 1 : 0,
  use: {
    trace: process.env.CI ? 'on-first-retry' : 'off',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
});
```

`on-first-retry`: los tests que pasan no generan artefactos (barato). Los que fallan y reintentan capturan trace completo (útil). Sin retries habilitados, usar `retain-on-failure` en su lugar.

### AbortSignal — timeout custom (v1.62+)

```typescript
// Timeout custom para RPC calls largos — evita espera infinita en tests wallet
test('deposito USDC con timeout', async ({ page }) => {
  // Web-first assertion con timeout custom
  await expect(
    page.getByText(/deposito confirmado/i),
    { signal: AbortSignal.timeout(15_000) }
  ).toBeVisible();
});
```

`AbortSignal.timeout(ms)` se puede pasar a cualquier operation (`page.goto`, `locator.click`, `expect`) y a web-first assertions. Ideal para RPC calls o operaciones blockchain que pueden tardar mas de lo esperado.

### locator.waitForFunction — esperar animaciones (v1.62+)

```typescript
// Esperar hasta que un elemento con Framer Motion tenga transform aplicado
await locator.waitForFunction((el) => {
  const transform = el.getAttribute('style')?.includes('transform');
  return transform || el.classList.contains('animate-show');
});

// También util para esperar que un loading spinner desaparezca
await page.waitForFunction(() => {
  const spinner = document.querySelector('[data-testid="loading"]');
  return !spinner || spinner.getAttribute('aria-busy') === 'false';
});
```

`waitForFunction()` es la alternativa a `waitForTimeout()` para esperar resultados de funciones JS (útil cuando las animaciones CSS/Framer Motion no son observables via locator).

### Scroll option — skip auto scroll-into-view (v1.62+)

```typescript
// Click sin auto scroll — util cuando el scroll del player causa flakiness
await page.getByRole('button', { name: /conectar/i }).click({ scroll: 'none' });
```

La `scroll` option (`'auto'` | `'none'`) en acciones permite skip auto scroll-into-view. Ideal cuando el scroll del player causa flakiness en tests de UI con contenido dinámico (lobby con lista de jugadores, tablas de duelos).

### retryStrategy: 'isolated' — flaky tests en CI (v1.62+)

```typescript
// playwright.config.ts — retries solo al final, en un worker
export default defineConfig({
  testConfig: {
    retryStrategy: 'isolated', // reintentos en lote al final, sin parallelismo
  },
  // ...
});
```

`retryStrategy: 'isolated'` es ideal para tests de VRF/duel lifecycle que son flaky por timing de blockchain — los retries corren secuencialmente, sin competir por parallelismo con otros tests.

### WebP screenshots — mas espacio en CI (v1.62+)

```typescript
// playwright.config.ts
export default defineConfig({
  use: {
    screenshot: {
      mode: 'only-on-failure',
      format: 'webp', // mas pequeno que PNG, misma calidad visual
    },
  },
});
```

Reduce el tamaño de snapshots visuales ~60% comparado con PNG. Compatible con visual regression tools.

### Playwright MCP + Test Agents (v1.62+)

```bash
# Controlar test suite desde MCP/CLI
npx playwright mcp

# Generar agent definitions para LLMs
npx playwright init-agents --loop=claude
```

MCP bundleado permite controlar Playwright tests via MCP protocol (ver [docs](https://playwright.dev/docs/getting-started-mcp)). Playwright Test Agents: planner/generator/healer — agentes definidos para guiar LLMs en build/repair de tests (ver [docs](https://playwright.dev/docs/test-agents)).

### locator.drop() — upload zones (v1.60+)

CryptoDuels upload validation verifica por content signature (magic bytes). Playwright `locator.drop()` simula drag-and-drop real con DataTransfer:

```typescript
await page.locator('#upload-dropzone').drop({
  files: [{ name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from('...') }],
});

// Tambien soporta clipboard-like data
await page.locator('#upload-dropzone').drop({
  data: { 'text/plain': 'contenido', 'text/uri-list': 'https://ejemplo' },
});
```

### tracing.startHar() — HAR recording (v1.60+)

HAR recording como tracing API con `await using` para debug de tests flaky:

```typescript
await using har = await context.tracing.startHar('trace.har');
const page = await context.newPage();
await page.goto('/lobby');
await page.getByRole('button', { name: /buscar duelo/i }).click();
// HAR finalizado automaticamente al salir del scope
```

### test.abort() — abortar test desde fixture/route (v1.60+)

```typescript
test('no permite contenido no verificado', async ({ page }) => {
  await page.route('**/api/upload', async (route) => {
    const contentType = route.request().headerValue('content-type');
    if (contentType?.includes('image/png') === false) {
      test.abort('Solo se aceptan imagenes PNG verificadas.');
      return route.abort();
    }
    return route.continue();
  });
});
```

### page.evaluate() con funciones como arg (v1.62+)

```typescript
// Evaluar directamente una function — tipo-safe vs strings
const result = await page.evaluate(
  ({ multiplier, base }) => base * multiplier,
  { multiplier: 2, base: 10 }
);

// addInitScript tambien acepta functions ahora
await page.addInitScript(() => { /* polyfills */ });
```

### page.route vs MSW — cuándo usar cada uno

| Criterio | `page.route()` | MSW (`@msw/playwright`) |
|----------|---------------|------------------------|
| Browser traffic (XHR/fetch) | ✅ nativo | ✅ vía Service Worker |
| Tráfico Node.js / SSR Next.js | ❌ | ✅ |
| WebSocket mocking | ✅ | limitado |
| GraphQL first-class | ❌ | ✅ |
| Reusar mocks entre unit y E2E | ❌ | ✅ |
| Simplicidad para E2E puro | ✅ | más setup |

**Regla CryptoDuels**: usar `page.route()` para mockear RPC calls, API REST, y flujos USDC en E2E. Si en el futuro se necesita reusar mocks entre Vitest (unit) y Playwright, evaluar `@msw/playwright`.

### Anti-patrones — no hacer esto

```typescript
// ❌ CSS brittle — se rompe en refactor de estilos
page.locator('.btn-primary')

// ❌ Wait fijo — origen de flakiness
await page.waitForTimeout(3000)

// ❌ Tests interdependientes — el test B depende del estado del test A
// Cada test debe ser autocontenido con su propio contexto y auth

// ❌ Barrel imports de fixtures
// import { test } from '../../fixtures'  → especificar la ruta completa

// ❌ Compartir un solo browser context entre tests paralelos
// Cada test debe tener su propio context (default con fullyParallel: true)
```

---

## Patrones Web3 para Playwright

### Autenticacion SIWE (NO username/password)

CryptoDuels usa SIWE (Sign-In with Ethereum, EIP-4361). Los tests E2E deben mockear el flujo de firma:

```typescript
// fixtures/web3.ts — Custom fixture para auth SIWE
import { test as base, type BrowserContext } from '@playwright/test';
import { privateKeyToAccount } from 'viem/accounts';

// Test wallet determinista — clave en env var TEST_WALLET_PRIVATE_KEY
// Usar Hardhat account #0 para tests locales (NUNCA en produccion)
const testAccount = privateKeyToAccount(
  process.env.TEST_WALLET_PRIVATE_KEY as `0x${string}`
);

type Web3Fixtures = {
  authenticatedContext: BrowserContext;
};

export const test = base.extend<Web3Fixtures>({
  authenticatedContext: async ({ browser }, use) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    // Inyectar mock de window.ethereum ANTES de navegar
    await page.addInitScript(() => {
      window.ethereum = {
        isMetaMask: true,
        selectedAddress: null,
        chainId: '0x7e4', // Ronin mainnet 2020
        request: async ({ method, params }) => {
          switch (method) {
            case 'eth_requestAccounts':
            case 'eth_accounts':
              return ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'];
            case 'eth_chainId':
              return '0x7e4';
            case 'personal_sign':
              // Firmar el mensaje SIWE con la test wallet
              // En tests reales, usar viem signMessage
              return '0xmocked_signature';
            case 'wallet_switchEthereumChain':
              return null;
            default:
              throw new Error(`Unhandled method: ${method}`);
          }
        },
        on: () => {},
        removeListener: () => {},
      };
    });

    await use(context);
    await context.close();
  },
});
```

### Wallet mocking (window.ethereum)

```typescript
// Inyectar wallet mock con estado reactivo
async function injectWalletMock(page: Page, options: {
  address: string;
  chainId: number;
  balance?: bigint;
}) {
  await page.addInitScript((opts) => {
    const listeners: Record<string, Function[]> = {};

    window.ethereum = {
      isMetaMask: true,
      selectedAddress: opts.address,
      chainId: `0x${opts.chainId.toString(16)}`,
      request: async ({ method }) => {
        switch (method) {
          case 'eth_requestAccounts':
          case 'eth_accounts':
            return [opts.address];
          case 'eth_chainId':
            return `0x${opts.chainId.toString(16)}`;
          case 'eth_getBalance':
            return `0x${(opts.balance ?? 0n).toString(16)}`;
          default:
            return null;
        }
      },
      on: (event: string, fn: Function) => {
        listeners[event] = listeners[event] || [];
        listeners[event].push(fn);
      },
      removeListener: (event: string, fn: Function) => {
        listeners[event] = (listeners[event] || []).filter(f => f !== fn);
      },
      emit: (event: string, ...args: unknown[]) => {
        (listeners[event] || []).forEach(fn => fn(...args));
      },
    };
  }, options);
}
```

### Flujos USDC (deposit/withdraw)

```typescript
// Test: flujo completo de deposito USDC
test('deposito USDC muestra balance actualizado', async ({ page }) => {
  // Mock de la transaccion de approve + deposit
  await page.route('**/api/rpc', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.method === 'eth_sendTransaction') {
      await route.fulfill({
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: '0xmocked_tx_hash',
        }),
      });
    } else {
      await route.continue();
    }
  });

  await page.goto('/deposit');
  await page.getByRole('spinbutton', { name: /cantidad/i }).fill('10');
  await page.getByRole('button', { name: /aprobar usdc/i }).click();

  // Esperar confirmacion on-chain (mockeada)
  await expect(page.getByText(/deposito confirmado/i)).toBeVisible();
  await expect(page.getByTestId('vault-balance')).toContainText('10.00');
});
```

### WebSocket testing para matchmaking

```typescript
// Interceptar WebSocket para simular matchmaking
test('matchmaking conecta y encuentra oponente', async ({ page }) => {
  // Playwright puede interceptar WS con page.on('websocket')
  const wsPromise = page.waitForEvent('websocket');

  await page.goto('/lobby');
  await page.getByRole('button', { name: /buscar duelo/i }).click();

  const ws = await wsPromise;

  // Verificar que se envia mensaje de matchmaking
  const frameSent = await ws.waitForEvent('framesent');
  const msg = JSON.parse(frameSent.payload as string);
  expect(msg.type).toBe('matchmaking:join');
});
```

---

## Playwright 1.60–1.62 — Novedades y breaking changes

### v1.61 (Jun 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| WebAuthn passkeys (`browserContext.credentials`) | Testing de login con biométrico / passwordless (futuro Ronin Waypoint) |
| WebStorage API (`page.localStorage`/`page.sessionStorage`) | Inspeccionar/inyectar datos de auth session en page, sin `addInitScript` |
| `apiResponse.securityDetails()` / `serverAddr()` | Verificar headers de seguridad (CSP, HSTS) en respuestas HTTP mockeadas |
| Video modes `on-all-retries`, `retain-on-first-failure` | Captura de video solo cuando importa — sin ruido en tests que pasan |
| `fullConfig.argv` / `fullConfig.failOnFlakyTests` | Acceder a flags CLI y config fraky desde `fullConfig` dentro de specs |
| `-G` shorthand | Abre Playwright Codegen con `-G` (mas rapido para QA ad-hoc) |
| HAR+trace incluyen WebSocket requests | Debug de matchmaking/WS ahora tiene coverage full en traces |

### v1.60 (May 2026) — Features y Breaking

`test.abort()` — abortar test desde fixture/route handler:

```typescript
await page.route('**/publish', (route) => {
  test.abort('No permitir publish en tests.');
  return route.abort();
});
```

`locator.drop()` — simular drag-and-drop para upload zones (CryptoDuels upload validation):

```typescript
await page.locator('#dropzone').drop({
  files: { name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from('...') },
});
```

`tracing.startHar()` / `tracing.stopHar()` — HAR recording como tracing API (`await using`):

```typescript
await using har = await context.tracing.startHar('trace.har');
const page = await context.newPage();
await page.goto('https://duels.local');
// HAR finalizado al salir del scope
```

`description` option en `getByRole()` — matching por accessible description (accesibilidad):

```typescript
page.getByRole('button', { description: /validar transaccion/i });
```

### v1.60 (May 2026) — Breaking changes

**Opciones removidas (deja de funcionar):**

| Removido | Reemplazo |
|----------|-----------|
| `Locator.ariaRef()` | Usar `locator.ariaSnapshot()` + `expect(locator).toMatchAriaSnapshot()` |
| `handle` option en `exposeBinding()` | Pasar datos via `page.evaluate()` |
| `logger` option en `connect()`/`connectOverCDP()` | Configurar logging a nivel de `playwright.config.ts` |
| `videosPath` / `videoSize` context options | Usar `recordVideo` en `playwright.config.ts` |

> **Impacto en CryptoDuels**: si el test suite tiene llamadas a `ariaRef()`, `exposeBinding({ handle })`, o `newContext({ videosPath })`, fallara al actualizar a 1.60+.

### v1.59 (Apr 2026) — Recall

[Screencast API](https://playwright.dev/docs/api/class-page#page-screencast) (`page.screencast` — video recording, action annotations, overlays, frame capture), `browser.bind()` para sesiones compartidas Playwright-CLI/MCP, [CLI debugger](https://playwright.dev/docs/debug#debugger-for-agents) (`npx playwright test --debug=cli`), [CLI trace analysis](https://playwright.dev/docs/debug#cli-trace-analysis) (`npx playwright trace`), async disposables (`await using`), `browserContext.setStorageState()` limpia IndexedDB, [page.ariaSnapshot()](https://playwright.dev/docs/api/class-page#page-aria-snapshot) y [page.pickLocator()](https://playwright.dev/docs/api/class-page#page-pick-locator), [page.consoleMessages()](https://playwright.dev/docs/api/class-page#page-console-messages).

### v1.62 (Jul 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **AbortSignal en operaciones y assertions** | Timeout custom en tests de wallet / RPC calls largos: `page.goto(url, { signal: AbortSignal.timeout(30_000) })`, `expect(locator).toBeVisible({ signal: AbortSignal.timeout(10_000) })` — no deshabilita el default timeout, pasar `timeout: 0` para eso (ver [docs](https://playwright.dev/docs/api/class-page#page-goto)) |
| **WebP screenshots** | Cambiar snapshots visuales de `.png` a `.webp` para reducir space en CI: `screenshot: { format: 'webp' }` (ver [docs](https://playwright.dev/docs/api/class-page#page-screenshot)) |
| `testConfig.retryStrategy: 'isolated'` | Reintento de tests flaky al final en un solo worker — ideal para flaky tests de VRF/duel lifecycle que no compiten en parallelismo (ver [docs](https://playwright.dev/docs/api/class-testconfig#test-config-retry-strategy)) |
| `locator.waitForFunction()` | Esperar until element function returns truthy — util para Framer Motion animations antes de hacer assertions (ver [docs](https://playwright.dev/docs/api/class-locator#locator-wait-for-function)) |
| `Reporter.preprocess()` | Marcar tests como skipped desde reporter, util para skip condicional basado en entorno (ej. skip accessibility si no se puede cargar axe) (ver [docs](https://playwright.dev/docs/api/class-reporter#reporter-preprocess)) |
| `apiResponse.timing()` | Timing info for API responses — mide latencia real de RPC/mocks, util para debug de perf en tests USDC (ver [docs](https://playwright.dev/docs/api/class-apiresponse#api-response-timing)) |
| Playwright MCP bundleado (`npx playwright mcp`) | Controlar test suite desde CLI/MCP — uso ad-hoc para QA rapida (ver [docs](https://playwright.dev/docs/getting-started-mcp)) |
| Component testing con stories (`mount()` fixture) | Mount React components con stories — un story encapsula props/fetch/mocks, gallery page renderiza stories on demand (ver [docs](https://playwright.dev/docs/test-components)) |
| **Scroll option en acciones** (`scroll: 'auto'` \| `'none'`) | Skip auto scroll-into-view en acciones — util cuando el scroll del player causa flakiness (ver [docs](https://playwright.dev/docs/actionability)) |
| **Functions como evaluate/initScript args** | `page.evaluate((arg => arg + 1), { data: [1,2,3] })` — mas seguro que strings (ver [docs](https://playwright.dev/docs/api/class-page#page-evaluate)) |
| **`test.abort()`** | Abortar test desde fixture/route handler con mensaje (ver [docs](https://playwright.dev/docs/api/class-test#test-abort)) |
| **`locator.drop()`** | Simular drag-and-drop de archivos para upload zones (ver [docs](https://playwright.dev/docs/api/class-locator#locator-drop)) |
| **`tracing.startHar()` / `tracing.stopHar()`** | HAR recording como primera-class tracing API con `await using` (ver [docs](https://playwright.dev/docs/api/class-tracing#tracing-start-har)) |
| **`credentials` storage state** | Incluir virtual WebAuthn passkeys en storage state para persistir entre contexts (ver [docs](https://playwright.dev/docs/api/class-browsercontext#browser-context-storage-state-option-credentials)) |
| **`fullConfig.failOnFlakyTests`** | Mirror del config option, reporters pueden explicar porque flaky fallo (ver [docs](https://playwright.dev/docs/api/class-fullconfig#full-config-fail-on-flaky-tests)) |
| **`mergeFiles` reporter option** | Group de HTML reporter para colapsar bloques (ver [docs](https://playwright.dev/docs/test-sharding#merging-reports)) |
| **Playwright Test Agents** | Agentes definidos para LLMs: planner/generator/healer — `npx playwright init-agents --loop=claude` (ver [docs](https://playwright.dev/docs/test-agents)) |
| **`expect.soft.poll()`** | Soporte para poll en expect soft (ver [docs](https://playwright.dev/docs/api/class-assertions#expect-soft-poll)) |

**Breaking 1.62**: Debian 11 no soportado mas. Actualizar imagen de CI si usa Debian 11.

### v1.62.1 — Bugfixes CRITICOS

El patch v1.62.1 (2026-07-30) corrige regressiones que **afectan directamente CryptoDuels**:

| Bugfix | Impacto CryptoDuels |
|--------|-------------------|
| `tsconfig "extends"` bare specifier no resuelve via `node_modules` walk-up [#41989](https://github.com/microsoft/playwright/issues/41989) | **CRITICO**: pnpm workspaces con tsconfig extends fallen en 1.62 |
| Directory-form `tsconfig` project references `"path": "../pkg"` fallos [#41998](https://github.com/microsoft/playwright/issues/41998) | **CRITICO**: CryptoDuels usa pnpm workspace symlinks, `../packages/shared` falla |
| A11y snapshot drops button name con aria-hidden SVG [#41985](https://github.com/microsoft/playwright/issues/41985) | Afecta auditorias de accesibilidad en CI |
| Image-type actionable elements no presentados en snapshot [#42013](https://github.com/microsoft/playwright/issues/42013) | `getByRole('image', ...)` no funciona en snapshot de accesibilidad |
| `page.evaluate()` branded primitive type no type-checks [#42000](https://github.com/microsoft/playwright/issues/42000) | Eval con types branded (`string & { brand }`) falla en TS |

> **Recomendacion**: actualizar a 1.62.1 en `package.json` y `pnpm exec playwright install` para evitar el bug de tsconfig.

---

> [!IMPORTANT]
> **Windows**: pin a **1.62.0+** (verificar compatibilidad con version de Node).
> **Verificar version**: `pnpm exec playwright --version` debe coincidir con `@playwright/test` version en `package.json`.

### Synpress / Auth / a11y — ver referencia

Para evitar inflar este SKILL.md, best practices de `storageState` (incluyendo `indexedDB: true` para SIWE), integracion Synpress para MetaMask real, y patrones de accesibilidad axe-core viven en:

**[advanced/playwright-1-59-features.md](advanced/playwright-1-59-features.md)** — Lectura obligatoria si vas a:

- Setup `storageState` para SIWE con tanto-widget (atencion: `indexedDB: true`)
- Integrar Synpress para tests con MetaMask real (suite de release)
- Activar `@axe-core/playwright` en CI para WCAG 2.2 AA

> **agent-browser a11y (v0.33+)**: para auditorias de accesibilidad ad-hoc, usar `agent-browser a11y [url]` en lugar de `agent-browser exec "axe.run()..."`. Soporta WCAG tag filtering (`--wcag aa`). `find role` (v0.32.4) ahora coincide con implicit ARIA roles y browser-computed accessible names.

> **agent-browser WebRTC (v0.32+)**: security hardening — domain allowlists bloquean WebRTC bypasses. Verificar que las URLs de test esten en la allowlist.

Recordatorio de defaults para CryptoDuels:

- `failOnFlakyTests: !!process.env.CI` — siempre activado en CI
- `toContainClass` (v1.58) en lugar de regex sobre `className`
- Auth state en `playwright/.auth/` (NUNCA commitear, agregar a `.gitignore`)
- agent-browser DEFAULT para QA visual; Playwright SOLO tests CI

---

## Guia de referencia por actividad

Consultar estos archivos segun la tarea:

### Escribiendo tests nuevos

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Tests E2E** | [test-suite-structure.md](core/test-suite-structure.md), [locators.md](core/locators.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Tests de componentes** | [component-testing.md](testing-patterns/component-testing.md) |
| **Tests de API** | [api-testing.md](testing-patterns/api-testing.md) |
| **Visual regression** | [visual-regression.md](testing-patterns/visual-regression.md) |
| **Page Object Model** | [page-object-model.md](core/page-object-model.md) |
| **Fixtures y hooks** | [fixtures-hooks.md](core/fixtures-hooks.md), [test-data.md](core/test-data.md) |
| **Autenticacion** | [authentication.md](advanced/authentication.md), [authentication-flows.md](advanced/authentication-flows.md) |
| **Date/time mocking** | [clock-mocking.md](advanced/clock-mocking.md) |
| **Archivos (upload/download)** | [file-operations.md](testing-patterns/file-operations.md) |
| **Formularios** | [forms-validation.md](testing-patterns/forms-validation.md) |
| **Accesibilidad** | [accessibility.md](testing-patterns/accessibility.md) |
| **Seguridad (XSS, CSRF)** | [security-testing.md](testing-patterns/security-testing.md) |
| **Annotations y tags** | [annotations.md](core/annotations.md), [test-tags.md](core/test-tags.md) |
| **iFrames** | [iframes.md](browser-apis/iframes.md) |
| **Canvas/WebGL** | [canvas-webgl.md](testing-patterns/canvas-webgl.md) |
| **i18n** | [i18n.md](testing-patterns/i18n.md) |

### Mobile y responsive

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Device emulation** | [mobile-testing.md](advanced/mobile-testing.md) |
| **Touch gestures** | [mobile-testing.md](advanced/mobile-testing.md) |
| **Viewport/breakpoints** | [mobile-testing.md](advanced/mobile-testing.md) |

### Real-time y browser APIs

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **WebSocket/real-time** | [websockets.md](browser-apis/websockets.md) |
| **Geolocation/permisos** | [browser-apis.md](browser-apis/browser-apis.md) |
| **Multi-tab/popup** | [multi-context.md](advanced/multi-context.md) |
| **Service workers/PWA** | [service-workers.md](browser-apis/service-workers.md) |

### Debugging y troubleshooting

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Fallos generales** | [debugging.md](debugging/debugging.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Tests flaky** | [flaky-tests.md](debugging/flaky-tests.md) |
| **Selectores rotos** | [locators.md](core/locators.md), [debugging.md](debugging/debugging.md) |
| **Timeouts** | [assertions-waiting.md](core/assertions-waiting.md) |
| **Errores de consola** | [console-errors.md](debugging/console-errors.md) |

### Multi-usuario (duelos P2P)

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Dos jugadores en un test** | [multi-user.md](advanced/multi-user.md) |
| **Colaboracion real-time** | [multi-user.md](advanced/multi-user.md), [websockets.md](browser-apis/websockets.md) |

### Arquitectura

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **POM vs fixtures** | [pom-vs-fixtures.md](architecture/pom-vs-fixtures.md) |
| **Seleccion tipo de test** | [test-architecture.md](architecture/test-architecture.md) |
| **Mock vs servicios reales** | [when-to-mock.md](architecture/when-to-mock.md) |

### Framework (Next.js)

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Testing Next.js 16** | [nextjs.md](frameworks/nextjs.md) |
| **Testing React 19** | [react.md](frameworks/react.md) |

### Infraestructura y CI/CD

| Actividad | Archivos de referencia |
|-----------|----------------------|
| **Configuracion Playwright** | [configuration.md](core/configuration.md) |
| **CI/CD pipelines** | [ci-cd.md](infrastructure-ci-cd/ci-cd.md) |
| **GitHub Actions** | [github-actions.md](infrastructure-ci-cd/github-actions.md) |
| **Docker** | [docker.md](infrastructure-ci-cd/docker.md) |
| **Paralelismo/sharding** | [parallel-sharding.md](infrastructure-ci-cd/parallel-sharding.md) |
| **Performance** | [performance.md](infrastructure-ci-cd/performance.md) |
| **Coverage** | [test-coverage.md](infrastructure-ci-cd/test-coverage.md) |
| **Reporting** | [reporting.md](infrastructure-ci-cd/reporting.md) |

---

## Quick decision tree

```
Que necesitas hacer?
|
+-- QA visual rapido, smoke check?
|   --> agent-browser (CDP 9222, sin escribir test)
|   --> Skill: agent-browser, qa-visual
|
+-- Test E2E automatizado?
|   +-- Requiere wallet/SIWE?
|   |   --> Fixture web3 con window.ethereum mock
|   |   --> Skill: frontend-web3, siwe-authentication
|   |
|   +-- Requiere 2 jugadores simultaneos?
|   |   --> Playwright multi-context (browser.newContext x2)
|   |   --> Skill: e2e-testing-patterns
|   |
|   +-- Flujo USDC (deposit/withdraw)?
|   |   --> Mock RPC + verificar eventos on-chain
|   |   --> Skill: frontend-web3
|   |
|   +-- Matchmaking WebSocket?
|   |   --> page.waitForEvent('websocket') + frame assertions
|   |
|   +-- Upload validacion?
|   |   --> locator.drop({ files: [...] }) con DataTransfer (v1.60+)
|   |
|   +-- Test E2E standard (UI sin Web3)?
|       --> Patterns estandar de Playwright
|       --> Skill: e2e-testing-patterns
|
+-- Test unitario / componente?
|   +-- Component React individual?
|   |   --> mount() fixture con stories (component testing v1.62+)
|   |   --> Doc: https://playwright.dev/docs/test-components
|   |
|   +-- Hook / logica pura?
|   |   --> Vitest + React Testing Library (NO Playwright)
|   |   --> Skill: react-component-testing, vitest
|
+-- Debugging test flaky?
|   +-- Debug en terminal (agentic workflow)?
|   |   --> npx playwright test --debug=cli (--debug=cli v1.59+)
|   |   --> npx playwright trace actions (v1.59+)
|   |
|   +-- HAR recording para debug HTTP?
|   |   --> tracing.startHar() / stopHar() con await using (v1.60+)
|   |
|   +-- Trace viewer?
|   |   --> tracing.start() + trace --open
|   |
|   +-- Debug local (DevTools)?
|   |   --> npx playwright test --debug (open headed)
|   |
|   --> debugging/flaky-tests.md
|   --> Activar failOnFlakyTests en CI
|
+-- Abortar test desde fixture/route?
|   --> test.abort('reason') (v1.60+)
|
+-- Verificar clases CSS?
|   --> toContainClass (v1.58+), NO regex en className
|
+-- Scroll causa flakiness en click?
|   --> click({ scroll 'none' }) (v1.62+)
|
+-- Inspeccionar localStorage/sessionStorage?
|   --> page.localStorage() / page.sessionStorage() (v1.61+)
|
+-- Capturar video en reintentos?
|   --> video: 'on-all-retries' (v1.61+)
|
+-- Verificar headers de seguridad en respuestas?
|   --> apiResponse.securityDetails() (v1.61+)
|
+-- Medir timing de API responses?
|   --> apiResponse.timing() (v1.62+)
|
+-- Esperar animaciones Framer Motion antes de assert?
|   --> locator.waitForFunction() (v1.62+)
|
+-- Test flaky en CI (VRF/duel lifecycle)?
|   --> testConfig.retryStrategy: 'isolated' (v1.62+)
|
+-- Screenshot visual mas pequeno?
|   --> WebP format: screenshot: { format 'webp' } (v1.62+)
|
+-- Auditoria a11y ad-hoc?
|   --> agent-browser a11y [url] (v0.33+) — axe-core nativo
|
+-- Timeout custom en operaciones?
|   --> AbortSignal.timeout(ms) (v1.62+)
|
+-- Generar tests con AI?
|   +-- LLM planner/generator/healer?
|   |   --> npx playwright init-agents --loop=claude (v1.56+)
|   |   --> Doc: https://playwright.dev/docs/test-agents
|   |
|   +-- Controlar desde MCP?
|   |   --> npx playwright mcp (v1.62+)
|   --> Skill: agent-browser, generate-tests
```

## Validacion de tests

Despues de escribir o modificar tests:

```bash
# Ejecutar tests (pnpm, NO npm)
pnpm exec playwright test --reporter=list

# Si fallan: revisar trace
pnpm exec playwright show-trace

# Verificar flakiness (critico antes de merge)
pnpm exec playwright test --repeat-each=5

# Con failOnFlakyTests en CI
CI=true pnpm exec playwright test
```

## Skills relacionados

| Skill | Cuando usarlo |
|-------|--------------|
| [e2e-testing-patterns](../e2e-testing-patterns/) | Estrategia general E2E, patterns de test |
| [qa-visual](../qa-visual/) | QA visual con agent-browser |
| [agent-browser](../agent-browser/) | Automatizacion browser via CDP |
| [frontend-web3](../frontend-web3/) | Wallet connection, USDC flows, Wagmi v2 |
| [siwe-authentication](../siwe-authentication/) | Autenticacion SIWE (EIP-4361) |
| [react-component-testing](../react-component-testing/) | Tests de componentes con Vitest + RTL |
| [vitest](../vitest/) | Configuracion y patterns Vitest |
