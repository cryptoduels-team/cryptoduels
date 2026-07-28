---
name: playwright-best-practices
description: "Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI. Incluye decision agent-browser vs Playwright (director prefiere agent-browser para QA visual), POM, CI/CD, flaky tests, accesibilidad, Synpress para MetaMask real, features v1.59–v1.61 (Screencast API, browser.bind, CLI debugger, WebAuthn passkeys, WebStorage API, video modes, HAR+trace WS), y v1.62 (AbortSignal cancellation, WebP screenshots, fixtures.mount, isolated retries, playwright-cli, reporter.preprocess, mergeFiles)."
license: MIT
metadata:
  author: currents.dev (adaptado para CryptoDuels)
  version: "2.4"
  stack: "Next.js 16.2, React 19, pnpm, Vitest (unit), Playwright (E2E)"
  related_skills:
    - e2e-testing-patterns
    - qa-visual
    - agent-browser
    - frontend-web3
    - siwe-authentication
  last_verified: "2026-07-28"
  scope: frontend
auto_invoke:
  - "Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI"
---

> Verificado: 2026-07-28. Playwright **1.62.0** (ultima estable, 2026-07-24). 1.62 (Jul 2026): **AbortSignal cancellation** (`click({ signal })`, `toBeVisible({ signal })`, etc. — `AbortController` para cancelar operaciones largas), **WebP screenshots** (`.webp` snapshots lossless/lossy via quality, `page.screenshot({ type: 'webp', quality: 50 })`), **`fixtures.mount()`** (component testing stories-and-galleries model), **`testConfig.retryStrategy: 'isolated'`** (retries ejecutados al final en un worker para minimizar interference), **`Reporter.preprocess()`** (custom filtering — skip/exclude/fixed/failing tests en reporter), **`apiResponse.timing()`** (resource timing), **`scroll` option** en acciones (`auto`|`none`), **`locator.waitForFunction()`** (wait hasta que function retorne truthy), **`page.evaluate()`** / `page.addInitScript()` now accept functions, **Playwright MCP** bundle (`npx playwright mcp`), **`playwright-cli`** bundle (`npx playwright cli`), **HTML `mergeFiles: true`** config option. Chrome 151, Firefox 153, WebKit 26.5. 1.61 (Jun 2026): WebAuthn passkeys API (`browserContext.credentials`), WebStorage API (`page.localStorage`/`page.sessionStorage`), `apiResponse.securityDetails()`/`serverAddr()`, video modes (`on-all-retries`, `retain-on-first-failure`), `fullConfig.argv`, `fullConfig.failOnFlakyTests`, `-G` shorthand, HAR+trace incluyen WebSocket requests. 1.60 (May 2026): **Breaking** — removed `Locator.ariaRef()`, `handle` option en `exposeBinding`, `logger` option en `connect`/`connectOverCDP`, `videosPath`/`videoSize` context options. 1.59 (Apr 1, 2026): Screencast API (`page.screencast`), `browser.bind()` para sesiones compartidas Playwright-CLI/MCP, CLI debugger (`--debug=cli`), CLI trace analysis (`npx playwright trace`), async disposables (`await using`), `browserContext.setStorageState()`, AI-optimized accessibility snapshots. 1.58: Timeline/Speedboard en HTML report, `isLocal` CDP, `failOnFlakyTests`, `toContainClass`. 1.57: Chrome for Testing, removed `_react`/`_vue`/`:light` selectors. 1.56: Test Agents (planner/generator/healer). **v1.50–1.52 (feb–abr 2025)**: `toContainClass`, `testProject.workers`, `failOnFlakyTests` config, `testResult.annotations` por retry, `maxRedirects` en API requests, aria snapshot `/children`+`/url`. **Deprecados**: `page.type()`, `locator.type()` → usar `locator.fill()`. **Breaking 1.60**: dropped `ariaRef()`, `handle` option, `logger` option, `videosPath`/`videoSize`. **Breaking 1.59**: dropped macOS 14 WebKit, removed `@playwright/experimental-ct-svelte`. **Decisión director**: agent-browser preferido para QA visual ad-hoc; Playwright reservado a tests reproducibles automatizados.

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
| Accesibilidad automatizada (axe-core) | Playwright | Integracion @axe-core/playwright |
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

### v1.60 (May 2026) — Breaking changes

**Opciones removidas (deja de funcionar):**

| Removido | Reemplazo |
|----------|-----------|
| `Locator.ariaRef()` | Usar `getByRole()` directamente |
| `handle` option en `exposeBinding()` | Pasar datos via `page.evaluate()` |
| `logger` option en `connect()`/`connectOverCDP()` | Configurar logging a nivel de `playwright.config.ts` |
| `videosPath` / `videoSize` context options | Usar `video` en `use` de `playwright.config.ts` |

> **Impacto en CryptoDuels**: si el test suite tiene llamadas a `ariaRef()`, `exposeBinding({ handle })`, o `newContext({ videosPath })`, fallara al actualizar a 1.60+.

### v1.62 (Jul 2026) — Novedades

**Features principales:**

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **AbortSignal cancellation** — `click({ signal })`, `toBeVisible({ signal })`, `navigate({ signal })`, etc. | Cancelar operaciones largas (RPC calls lentas, WS reconnects) sin esperar timeout completo. `const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 5000); await page.getByRole('button').click({ signal: ctrl.signal });` — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **WebP screenshots** — `toHaveScreenshot('name.webp')` lossless, `screenshot({ type: 'webp', quality: 50 })` lossy | Visual regression tests con snapshots WebP — hasta 3x mas compacto que PNG sin perder calidad. Ideal para CI storage. — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`fixtures.mount()`** — component testing stories-and-galleries model | Montar componentes React con props/mock providers desde E2E. `const comp = await mount('Vault/Balance');` — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`testConfig.retryStrategy: 'isolated'`** — retries al final en un worker | Minimizar interference entre retries fraky en CI. `retries: 2, retryStrategy: 'isolated'` — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`Reporter.preprocess()`** — custom filtering de tests | Marcar tests como skip/excluded/fixed/failing desde reporter, antes de ejecutar. — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`apiResponse.timing()`** — resource timing info | Medir latencia real de respuestas API mockeadas o reales — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`scroll: 'auto' | 'none'`** en acciones | Opt-out de scroll-into-view automatico — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`locator.waitForFunction()`** — wait hasta function truthy | Esperar a que un predicate en el DOM retorne truthy — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **`page.evaluate()` / `addInitScript()` accept functions** | Pasars functions en vez de strings — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **Playwright MCP + playwright-cli bundled** | `npx playwright mcp` / `npx playwright cli` — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |
| **HTML `mergeFiles: true`** config | Merge files grouping en HTML report via config — fuente: [Playwright 1.62 release](https://github.com/microsoft/playwright/releases/tag/v1.62.0) |

### v1.59 (Apr 2026) — Recall

Screencast API (`page.screencast`), `browser.bind()` para sesiones compartidas Playwright-CLI/MCP, CLI debugger (`--debug=cli`), CLI trace analysis (`npx playwright trace`), async disposables (`await using`), `browserContext.setStorageState()`, AI-optimized accessibility snapshots.

---

> [!IMPORTANT]
> **Windows**: pinear **1.62.0+** (NO usar versiones con regression reportadas).
> **Verificar version**: `pnpm exec playwright --version` debe coincidir con `@playwright/test` version en `package.json`.

### Synpress / Auth / a11y — ver referencia

Para evitar inflar este SKILL.md, best practices de `storageState` (incluyendo `indexedDB: true` para SIWE), integracion Synpress para MetaMask real, y patrones de accesibilidad axe-core viven en:

**[advanced/playwright-1-59-features.md](advanced/playwright-1-59-features.md)** — Lectura obligatoria si vas a:

- Setup `storageState` para SIWE con tanto-widget (atencion: `indexedDB: true`)
- Integrar Synpress para tests con MetaMask real (suite de release)
- Activar `@axe-core/playwright` en CI para WCAG 2.2 AA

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
|   +-- Test E2E standard (UI sin Web3)?
|       --> Patterns estandar de Playwright
|       --> Skill: e2e-testing-patterns
|
+-- Test unitario / componente?
|   --> Vitest + React Testing Library (NO Playwright)
|   --> Skill: react-component-testing, vitest
|
+-- Debugging test flaky?
|   --> debugging/flaky-tests.md
|   --> Activar failOnFlakyTests en CI
|
+-- Verificar clases CSS?
|   --> toContainClass (v1.58+), NO regex en className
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
+-- Cancelar operacion larga (RPC lenta, WS hang)?
|   --> AbortController + { signal } en click/toBeVisible/navigate (v1.62+)
|
+-- Screenshot visual regression mas compacto?
|   --> toHaveScreenshot('name.webp') lossless o quality: 50 lossy (v1.62+)
|
+-- Retry fraky interfere con otros tests?
|   --> retryStrategy: 'isolated' (v1.62+)
|
+-- Generar tests con AI?
    --> npx playwright init-agents --loop=claude
    --> Adaptar fixtures Web3 manualmente post-generacion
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
