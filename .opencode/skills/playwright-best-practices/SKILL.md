---
name: playwright-best-practices
description: "Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI. Incluye decision agent-browser vs Playwright, POM, CI/CD, flaky tests, accesibilidad, Synpress para MetaMask real, y features v1.59–v1.63 (AbortSignal, WebP screenshots, isolated retries, waitForFunction, scroll:none, credentials storageState, agent-browser MCP, playwright-cli, init-agents, Reporter.preprocess, mergeFiles, test locks, locator.visible(), ariaSnapshotJSON(), structured traces)."
license: MIT
metadata:
  author: currents.dev (adaptado para CryptoDuels)
  version: "2.6"
  stack: "Next.js 16.3.4, React 19.2.8, pnpm 12.1.0, Vitest 4.1.11 (unit), Playwright 1.63.0 (E2E)"
  related_skills:
    - e2e-testing-patterns
    - qa-visual
    - agent-browser
    - frontend-web3
    - siwe-authentication
  last_verified: "2026-09-08"
scope: frontend
auto_invoke:
  - "Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI"
---

> Verificado: 2026-09-08. Playwright **1.63.0** (ultima estable, 2026-09-04 — https://github.com/microsoft/playwright/releases/tag/v1.63.0). 1.63.0 (Sep 2026): **test locks** (`test('...', { lock: 'shared-resource' })` — tests con mismo lock nunca corren concurrentes, ideal para MockVRFCoordinator compartido), **locator.visible()** (replacement recomendado de `:visible` CSS para asserts de visibilidad), **cross-frame locate** (localizar entre frames sin selector específico — util para modal Tanto Widget en iframe), **locator.ariaSnapshotJSON()** (snapshot de accesibilidad como JSON para testing programatico), **test.step con subtitle/params** (pasos estructurados en traces), **traces con aria+screen snapshots** (`trace: { snapshots: { dom: true, aria: true, screen: true } }`), **reporter Perfetto** (export de traces a formato Perfetto), **HTML report waterfall** (duracion visual por test en reporte). Breaking: Ubuntu 20.04 no soportado. `@playwright/experimental-ct-*` packages ya no se actualizan (migrar a stories model, ver testing-patterns/component-testing.md). 1.62.1 (Jul 2026): patch release sin cambio de features — aria-snapshot fixes #41985 (nombre de button perdido con texto anidado en spans + SVG aria-hidden) y #42013 (elementos accionables de tipo image no presentados en el snapshot). 1.62 (Jul 2026): **AbortSignal** en operaciones y web-first assertions (timeout custom en tests wallet), **WebP screenshots** (reducir tamaño de snapshots visuales), `Reporter.preprocess()` (marcar tests como skipped desde reporter), `testConfig.retryStrategy: 'isolated'` (retries al final en un worker para flaky VRF/duel), `locator.waitForFunction()` (esperar until element function returns truthy — ideal para Framer Motion animations), `apiResponse.timing()` (timing info en responses), Playwright MCP bundleado (`npx playwright mcp`), `playwright-cli` (control CLI desde MCP), `credentials` en storage state (persistir WebAuthn passkeys entre contexts), scroll action option (`'auto'`/`'none'` — evitar scroll interferente en tests wallet), `mergeFiles` reporter option, `init-agents --loop` (generar agent definitions con Claude/VSCode/opencode), component testing con stories (`mount()`). Breaking: Debian 11 no soportado, @playwright/experimental-ct-react/vue/svelte REMOVED — usar @playwright/test stable (component testing integrado, ver testing-patterns/component-testing.md). agent-browser **0.37.0** (2026-09-08): **video recording 30fps** (`record start/restart`, `--fps 1-60`, WebM/MP4 — grabar sesiones E2E para debug visual), **WebMCP availability output** (reporta estado WebMCP en startup), **session setup inheritance** (nuevas tabs heredan headers, credentials, UA, locale, timezone, routes, color scheme, init scripts — util para tests multi-tab SIWE). 0.36.0: WebMCP experimental opt-out (`--no-webmcp`). 0.35.2: hardening origin validation (DNS rebinding, HTTPS allowlist + token auth). 0.35.1: fix launcher Windows ARM64 + stream URL tracking + snapshot diff refs reset. 0.35.0: `--ca-cert` para proxy privado. 0.34.0: **persistent session-to-tab binding** (`--pin-tab`, `data.targetId` — sessions via `--cdp`/`--auto-connect` recuerdan target entre restarts, `tab_gone` estable si tab cerrado externamente), **`agent-browser doctor` fixed on Windows** (version detection sin spawn de Chrome, sin hangs). 0.33.0: `agent-browser a11y [url]` — axe-core WCAG audits nativos. 0.32.0: domain allowlists bloquean WebRTC bypasses. 0.32.4: `find role` mejora — implicit ARIA roles. 1.61 (Jun 2026): WebAuthn passkeys, `apiResponse.securityDetails()`/`serverAddr()`, video modes, `fullConfig.argv`, `-G` shorthand, HAR+trace WS, mergeFiles HTML reporter. 1.60 (May 2026): **Breaking** — removed `Locator.ariaRef()`, `handle` option en `exposeBinding`, `logger` option en `connect`/`connectOverCDP`, `videosPath`/`videoSize` context options. 1.59 (Apr 2026): Screencast API, `browser.bind()`, CLI debugger, async disposables, AI-a11y snapshots. 1.58: Timeline/Speedboard, `isLocal` CDP, `failOnFlakyTests`, `toContainClass`. 1.57: Chrome for Testing. **Deprecados**: `page.type()` → `locator.fill()`. **Breaking 1.60**: dropped `ariaRef()`, `handle`, `logger`, `videosPath`/`videoSize`. **Decisión director**: agent-browser preferido para QA visual ad-hoc; Playwright reservado a tests reproducibles automatizados.

# Playwright Best Practices — CryptoDuels

## Contexto CryptoDuels

CryptoDuels es una plataforma de duelos P2P en Ronin. El frontend es Next.js 16.3.4 (App Router) + React 19.2.8 + Tailwind v4 + shadcn/ui. La autenticacion usa SIWE (EIP-4361), NO username/password. Los flujos criticos involucran wallet connection, USDC deposit/withdraw, matchmaking WebSocket, y resolucion VRF on-chain.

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
| Grabar sesion E2E para debug visual | **agent-browser** | `record start` a 30fps (v0.37.0), WebM/MP4 |
| Test E2E que debe correr en CI | Playwright | Reproducible, headless, paralelo |
| Regression test permanente | Playwright | Se commitea, corre en cada PR |
| Test multi-usuario (2 jugadores en duelo) | Playwright | Multiples browser contexts controlados |
| Flujo completo connect -> deposit -> duel -> withdraw | Playwright | Assertions tipadas, retry automatico |
| Accesibilidad automatizada (axe-core) | Playwright — O bien `agent-browser a11y [url]` (v0.34+ — mas rapido para auditorias ad-hoc) |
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

> **v1.63**: usar `locator.visible()` en vez de `:visible` CSS para checks de visibilidad. `expect(locator).toBeVisible()` ya tiene auto-retry incorporado.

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

// Control manual — abortar desde otro contexto (ej. timeout de usuario)
test('cancel operacion larga', async ({ page }) => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 5000);
  await expect(page.getByText(/confirmado/i), { signal: controller.signal, timeout: 0 }).toBeVisible();
});
```

`AbortSignal.timeout(ms)` se puede pasar a cualquier operation (`page.goto`, `locator.click`, `expect`) y a web-first assertions. Ideal para RPC calls o operaciones blockchain que pueden tardar mas de lo esperado.

**Importante**: pasar un signal NO desactiva el timeout por defecto. Si necesitas solo el signal sin timeout, pasa `timeout: 0`. Esto es critico para operaciones que pueden tardar indefiniteamente (ej. esperar confirmacion on-chain sin limite de tiempo).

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

Para limpiar estado entre retries, usar `testInfo.retry` dentro del test:

```typescript
test('flujo VRF con retry cleanup', async ({ page }, testInfo) => {
  if (testInfo.retry) {
    // Limpiar estado de servidor antes de reintentar
    await page.route('**/api/cleanup', route => route.fulfill({ status: 200 }));
  }
  // ... test logic
});
```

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

// Visual regression — lossless WebP (golden snapshot)
await expect(page).toHaveScreenshot('homepage.webp');

// Standalone screenshots — lossy WebP (trade quality for size)
await page.screenshot({ path: 'page.webp', quality: 50 });
```

Reduce el tamaño de snapshots visuales ~60% comparado con PNG. Visual regression usa lossless WebP por defecto (quality 100). Standalone screenshots permiten lossy con `quality: 50` para reducir mas tamano. Compatible con visual regression tools.

### Playwright MCP + CLI — control desde CLI (v1.62+)

```bash
# Playwright MCP server — controlar test suite desde MCP protocol
npx playwright mcp

# Playwright CLI — control agentic desde CLI
npx playwright cli
```

Ambos estan ahora bundleados con Playwright 1.62+. `playwright mcp` permite control via MCP protocol (usado por agent-browser y agentes). `playwright cli` es el control agentic programatico para debugging y automatizacion de test runs. Integrar con el flow de agent-browser cuando sea necesario.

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

// ❌ Auto-scroll antes de clicks en wallet UI — puede interceptar clicks
// Usar scroll: 'none' para clicks en botones de approve/deposit
await page.getByRole('button', { name: /aprobar/i }).click({ scroll: 'none' });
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

  // Usar scroll: 'none' para evitar que Playwright haga scroll
  // automatico antes del click — puede interferir con wallet UIs
  await page.getByRole('button', { name: /aprobar usdc/i }).click({ scroll: 'none' });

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
| `apiResponse.securityDetails()` / `serverAddr()` | Verificar headers de seguridad (CSP, HSTS) en respuestas HTTP mockeadas |
| Video modes `on-all-retries`, `retain-on-first-failure` | Captura de video solo cuando importa — sin ruido en tests que pasan |
| `fullConfig.argv` / `fullConfig.failOnFlakyTests` | Acceder a flags CLI y config fraky desde `fullConfig` dentro de specs |
| `-G` shorthand | Abre Playwright Codegen con `-G` (mas rapido para QA ad-hoc) |
| HAR+trace incluyen WebSocket requests | Debug de matchmaking/WS ahora tiene coverage full en traces |

### v1.60 (May 2026) — Breaking changes

**Opciones removidas (deja de funcionar):**

| Removido | Reemplazo |
|----------|-----------|
| `Locator.ariaRef()` | Usar `getByRole()` directamente, o `locator.ariaSnapshot()` para snapshots de accesibilidad |
| `handle` option en `exposeBinding()` | Pasar datos via `page.evaluate()` |
| `logger` option en `connect()`/`connectOverCDP()` | Configurar logging a nivel de `playwright.config.ts` |
| `videosPath` / `videoSize` context options | Usar `video` en `use` de `playwright.config.ts` |

> **Impacto en CryptoDuels**: si el test suite tiene llamadas a `ariaRef()`, `exposeBinding({ handle })`, o `newContext({ videosPath })`, fallara al actualizar a 1.60+.

### v1.59 (Apr 2026) — Recall

Screencast API (`page.screencast`), `browser.bind()` para sesiones compartidas Playwright-CLI/MCP, CLI debugger (`--debug=cli`), CLI trace analysis (`npx playwright trace`), async disposables (`await using`), `browserContext.setStorageState()`, AI-optimized accessibility snapshots.

### v1.62 (Jul 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **AbortSignal en operaciones y assertions** | Timeout custom en tests de wallet / RPC calls largos: `page.goto(url, { signal: AbortSignal.timeout(30_000) })`, `expect(locator).toBeVisible({ signal: AbortSignal.timeout(10_000) })` |
| **WebP screenshots** | Cambiar snapshots visuales de `.png` a `.webp` para reducir espacio en CI: `screenshot: { format: 'webp' }`, `toHaveScreenshot('homepage.webp')` |
| **WebStorage API** (`page.localStorage`/`page.sessionStorage`) | Inspeccionar/inyectar datos de auth session en page sin `addInitScript` — útil para debug de SIWE token tras autenticacion |
| `testConfig.retryStrategy: 'isolated'` | Reintento de tests flaky al final en un solo worker — ideal para flaky tests de VRF/duel lifecycle que no compiten en parallelismo |
| `locator.waitForFunction()` | Esperar until element function returns truthy — util para Framer Motion animations antes de hacer assertions |
| `Reporter.preprocess()` | Marcar tests como skipped desde reporter, util para skip condicional basado en entorno (ej. skip accessibility si no se puede cargar axe) |
| `apiResponse.timing()` | Timing info for API responses — mide latencia real de RPC/mocks, util para debug de perf en tests USDC |
| **Playwright MCP + CLI bundleados** | `npx playwright mcp` (MCP server) + `npx playwright cli` (CLI agentic). Controlar test suite desde CLI/MCP — uso ad-hoc para QA rapida. Se integra con agent-browser flow |
| **`credentials` en storageState** | Persistir WebAuthn passkeys entre browser contexts via `browserContext.storageState({ credentials: [...] })` — útil para testear Ronin Waypoint passkey login en el futuro |
| **Scroll action option (`'auto'`/`'none'`)** | Desactivar auto-scroll de Playwright en acciones — critico para wallet UIs donde el auto-scroll puede interceptar clicks de botones de approve/deposit. Usar: `{ scroll: 'none' }` |
| `mergeFiles` reporter option | Group test steps by file in HTML report instead of by test — useful for CI reports with hundreds of small component tests |
| **Component testing estable** (`mount()` fixture) | Component testing integrado en `@playwright/test` (reemplaza `@playwright/experimental-ct-*` removidos). Ver `testing-patterns/component-testing.md` para migrate |

**Breaking 1.62**: Debian 11 no soportado mas. `@playwright/experimental-ct-react`/`-vue`/`-svelte` **REMOVED** — usar `import { test, expect } from '@playwright/test'` con fixture `mount()` integrado (component testing estable).

> **Parche 1.62.1 (2026-07-30)**: fixes de accessibility snapshots relevantes para auditorias a11y — #41985 (nombre de button perdido cuando el texto esta anidado en spans con SVG `aria-hidden`) y #42013 (elementos accionables de tipo image no presentados en el snapshot). Fuente: https://github.com/microsoft/playwright/releases/tag/v1.62.1

### v1.63 (Sep 2026) — Features nuevas

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **test locks** (`test('...', { lock: 'name' })`) | Tests con mismo lock name nunca corren concurrentes cross-file/worker/project. Ideal para MockVRFCoordinator compartido entre tests de VRF que no pueden correr en paralelo |
| **locator.visible()** | Replacement recomendado de `:visible` CSS — usar `expect(locator).toBeVisible()` o `locator.isVisible()` en vez de `locator(':visible')` |
| **cross-frame locate** | Localizar elementos en frames sin especificar selector de frame — util para modal Tanto Widget que puede abrir en iframe embebido |
| **locator.ariaSnapshotJSON()** | Snapshot de accesibilidad como JSON estructurado — testing programatico de a11y sin parsear HTML |
| **test.step con subtitle/params** | Steps estructurados en traces con metadata — debugging de flujos complejos (deposit + approve + confirm) |
| **traces con aria+screen snapshots** | `trace: { snapshots: { dom: true, aria: true, screen: true } }` — captura completa de estado visual + a11y en traces |
| **reporter Perfetto** | Export de traces a formato Perfetto para analisis de performance en Chrome DevTools |
| **HTML report waterfall** | Duracion visual por test en HTML report — identificar tests lentos en CI |

**Breaking 1.63**: Ubuntu 20.04 no soportado. `@playwright/experimental-ct-*` packages ya no se actualizan — migrar a stories model (ver testing-patterns/component-testing.md).

> **Fuente**: https://github.com/microsoft/playwright/releases/tag/v1.63.0

### Playwright Test Agents — generar tests con AI (v1.62)

```bash
# Generar agent definitions para cada framework de IA
npx playwright init-agents --loop=claude    # Claude Code
npx playwright init-agents --loop=vscode   # Visual Studio Code
npx playwright init-agents --loop=opencode # OpenCode

# Agent definitions generadas:
# - 🎭 planner: explora app y produce un Markdown test plan
# - 🎭 generator: transforma el plan Markdown en archivos Playwright
# - 🎭 healer: ejecuta test suite y repara tests que fallan automaticamente
```

Las agent definitions son definitions optimizadas para cada modelo. Después de generarlas, el agente (Claude, VSCode, opencode) puede: explorar una feature -> generar tests -> ejecutar -> reparar failures automaticamente. Para CryptoDuels, adaptar los fixtures Web3 post-generacion.

---

> [!IMPORTANT]
> **Windows**: pin a **1.63.0** (verificar compatibilidad con version de Node).
> **Verificar version**: `pnpm exec playwright` debe devolver `1.63.0` — coincide con `@playwright/test` version en `package.json`.
> **Playwright MCP**: bundleado en 1.62 — `npx playwright mcp` y `npx playwright cli` disponibles sin instalaciones extra.
> **Ubuntu 20.04**: NO soportado desde 1.63.0 — usar Ubuntu 22.04+ en CI runners.

### Synpress / Auth / a11y — ver referencia

Para evitar inflar este SKILL.md, best practices de `storageState` (incluyendo `indexedDB: true` para SIWE), integracion Synpress para MetaMask real, y patrones de accesibilidad axe-core viven en:

**[advanced/playwright-1-59-features.md](advanced/playwright-1-59-features.md)** — Lectura obligatoria si vas a:

- Setup `storageState` para SIWE con tanto-widget (atencion: `indexedDB: true`)
- Integrar Synpress para tests con MetaMask real (suite de release)
- Activar `@axe-core/playwright` en CI para WCAG 2.2 AA

> **agent-browser a11y (v0.34+)**: para auditorias de accesibilidad ad-hoc, usar `agent-browser a11y [url]` en lugar de `agent-browser exec "axe.run()..."`. Soporta WCAG tag filtering (`--wcag aa`). `find role` (v0.32.4) ahora coincide con implicit ARIA roles y browser-computed accessible names.

> **agent-browser video (v0.37.0)**: grabar sesiones E2E a 30fps con `record start` / `record restart` / `--fps 1-60`. Formatos WebM/MP4. Util para documentar flujos de wallet o debugging visual de tests que fallan en CI. WebMCP availability output reporta estado en startup. Nuevas tabs heredan session setup (headers, credentials, UA, locale, timezone, routes, color scheme, init scripts).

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
|   --> WebP format: screenshot: { format: 'webp' } (v1.62+)
|
+-- Auditoria a11y ad-hoc?
|   --> agent-browser a11y [url] (v0.34+) — axe-core nativo
|
+-- Timeout custom en operaciones?
|   --> AbortSignal.timeout(ms) (v1.62+)
|
+-- Evitar auto-scroll que intercepta clicks?
|   --> scroll: 'none' en click actions (v1.62+) — critico para wallet UIs
|
+-- Persistir WebAuthn passkeys entre tests?
|   --> credentials en storageState (v1.62+)
|
+-- Generar tests con AI?
|   --> npx playwright init-agents --loop=claude
|   --> Adaptar fixtures Web3 manualmente post-generacion
|
+-- Prevenir tests concurrentes que comparten MockVRFCoordinator?
|   --> test locks: test('...', { lock: 'vrf-mock' }) (v1.63+)
|
+-- Verificar visibilidad de elemento?
|   --> locator.visible() o expect(locator).toBeVisible() — NO :visible CSS (v1.63+)
|
+-- Localizar en iframe (Tanto Widget modal)?
|   --> cross-frame locate sin selector especifico (v1.63+)
|
+-- Snapshot de accesibilidad como JSON?
|   --> locator.ariaSnapshotJSON() (v1.63+)
|
+-- Grabar sesion E2E para debug visual?
    --> agent-browser record start --fps 30 (v0.37.0)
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
