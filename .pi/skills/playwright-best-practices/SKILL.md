---
name: playwright-best-practices
description: "Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI. Incluye decision agent-browser vs Playwright, POM, CI/CD, flaky tests, accesibilidad, Synpress para MetaMask real, y features v1.59–v1.65 (AbortSignal, WebP screenshots, isolated retries, waitForFunction, scroll:none, credentials storageState, test locks, locator.visible(), aria traces, Perfetto reporter, WebMCP, video style, testProject.default, failures reporter, cdpSession timeout, breaking changes inert/aria/texto oculto, sharded run)."
license: MIT
metadata:
  author: currents.dev (adaptado para CryptoDuels)
  version: "2.11"
  stack: "Next.js 16.4.5, React 19.3.1, Node 24, pnpm 12.5.1, Vitest 5.1 (unit), Playwright 1.65.0 pin / 1.65.1 latest (E2E), axe-core 4.14.1, agent-browser 0.43.0 (repo) / 0.45.0 latest"
  related_skills:
    - e2e-testing-patterns
    - qa-visual
    - agent-browser
    - frontend-web3
    - siwe-authentication
  last_verified: "2026-12-01"
scope: frontend
auto_invoke:
  - "Use when relevant: \"Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI"
---

> Verificado: 2026-12-01. Playwright **1.65.1** (ultima estable, 2026-11-13 — https://github.com/microsoft/playwright/releases/tag/v1.65.1): 2 bugfixes, sin features ni breaking (clase decorada con campo `static` bajo `useDefineForClassFields: false`; columna de test location bajo Bun 1.4.4). El repo pinea **1.65.0** exacto (`apps/web/package.json`), que introduce 10 notable changes — ver "Breaking changes 1.65" abajo. **1.65 deja de testear Node 20**: usar 22, 24 o 26 (repo: `engines: node 24.x`); las imagenes Docker oficiales pasan a Node 26. axe-core **4.14.1** (2026-11-16) corrige falsos positivos de `color-contrast` y `target-size` con elementos `absolute`/`fixed`, y `meta-viewport-scale` ahora marca `user-scalable`/`maximum-scale` invalidos — https://github.com/dequelabs/axe-core/releases/tag/v4.14.1. Ultimas anteriores: 1.64.x estable, 1.64.0 → 1.64.1: sin breaking changes, sin nuevas features — solo bugfixes y mejoras menores. 1.64.0 (Oct 2026): **video `style`** (CSS in-line para personalizar point/highlight/title en videos — reemplaza `fontSize`, ahora DEPRECATO; util para grabar duel flows en CI con tipografia legible), **`fps` custom** en video config (control de framerate), **WebMCP** (`page.webmcp()` / `frame.webmcp()` — testear tools que la pagina registra via la API experimental WebMCP; Playwright MCP los expone como `webmcp_<tool>`, opt-out `--no-webmcp`; playwright-cli `webmcp-list`/`webmcp-call`); **`testProject.default`** (projects configurados sin ejecutarse por defecto — ideal para projects mobile-vs-desktop sin ejecutar mobile por error), **`video: 'on-first-failure'`** mode (video solo al primer fallo, no en retry), **`--reporter=perfetto`** ya no experimental, **`video: 'on-all-retries'`** y `retain-on-first-failure` ya estables. Todas las opciones de video disponibles en MCP y playwright-cli. 1.63.0 (Sep 2026): **test locks** (named locks previenen acceso concurrente a recursos compartidos entre workers — ideal para matchmaking queue y operator wallet compartidos), **`locator.visible()`** (reemplaza `:visible` CSS pseudo, locators que solo matchean elementos visibles), **aria y screen snapshots en traces** (`trace: { snapshots: { dom: true, aria: true, screen: true } }` — debugging a11y directo desde traces), **Perfetto reporter** (Trace Event Format para Perfetto UI / `chrome://tracing`), **`page.frameLocator()` sin selector** (busca cualquier frame en subtree), **`locator.ariaSnapshotJSON()`** (JSON en lugar de YAML para snapshots), **`page.on("dialogclosed")`** event, **`opfs`** en storage state, **typed API responses** (`request.get<User>("/api/users")` con `.json()` tipado), **`--add-reporter`** CLI option. Breaking: Ubuntu 20.04 ya no soportado, `@playwright/experimental-ct-*` packages EOL — usar `fixtures.mount()` stories model. 1.62.1 (Jul 2026): aria-snapshot fixes #41985 y #42013. 1.62 (Jul 2026): **AbortSignal** en operaciones y web-first assertions, **WebP screenshots**, `Reporter.preprocess()`, `testConfig.retryStrategy: "isolated"`, `locator.waitForFunction()`, `apiResponse.timing()`, Playwright MCP bundleado, `playwright-cli`, `credentials` en storage state, scroll action option (`"auto"`/`"none"`), `mergeFiles` reporter option, `init-agents --loop`, component testing con stories (`mount()`). Breaking 1.62: Debian 11 no soportado, `@playwright/experimental-ct-react/vue/svelte` REMOVED. agent-browser **0.45.0** (2026-11-25 — npm latest, https://github.com/vercel-labs/agent-browser/releases/tag/v0.45.0): añade motor Firefox sobre WebDriver BiDi (`--engine firefox`, Firefox 150+); para nuestro uso (Chrome CDP) no cambia nada. **0.44.0** (2026-11-23 — https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0): hardening de seguridad — loopback Host matches, `Origin==Host` en WS, args MCP con flag-globales (#2681), allowlist vacía fail-closed, session locks owner-only; añade `webmcp invoke` (WebMCP), provider Ladybird, rechaza flags desconocidos; las refs post-navegación fallan en vez de colgar. El repo corre **0.43.0** (2026-11-12 — https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0): snapshot hints para controles con nombre accesible vacio o compartido, comando sobre pestaña ya cerrada falla con `Target closed` en vez de agotar el timeout, recordings con device scale emulado a densidad completa. Requiere Node 22+ desde 0.42.0. Subir a 0.45.0 es mejora de seguridad + motor Firefox opcional, sin breaking documentado para nuestro uso (Chrome CDP). Detalle completo en [agent-browser](../agent-browser/). 1.61 (Jun 2026): WebAuthn passkeys, apiResponse.securityDetails(), video modes, fullConfig.argv. **Decisión director**: agent-browser preferido para QA visual ad-hoc; Playwright reservado a tests reproducibles automatizados.

# Playwright Best Practices — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- Playwright es para **dinero y autenticación visibles en el navegador** (deposit, approve, withdraw, entrada a duelo, SIWE). Un E2E que aserta clases CSS, animaciones o layout es un change detector lento: su lugar es Vitest con Testing Library.
- Respetar la política de dos niveles de `scripts/e2e-affected.mjs`: los money paths siempre corren y son los únicos que pueden bloquear; el resto se reporta sin bloquear.
- El estado on-chain no se verifica con `page.route()`: eso es wire tier del worker o un test de integración. Playwright verifica que el jugador ve el resultado correcto.
- Gate: `pnpm test:hygiene`.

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

### Retries, trace y workers — la config real

La config viva es `apps/web/playwright.config.ts`. Extracto de lo que manda, con el motivo al lado:

```typescript
// apps/web/playwright.config.ts — extracto
workers: process.env.CI ? 1 : 2,
retries: process.env.CI ? 2 : 0,
failOnFlakyTests: !!process.env.CI,
reporter: process.env.CI
  ? [['html', { open: 'never' }], ['github']]
  : [['html', { open: 'on-failure' }]],
use: {
  trace: process.env.CI ? 'retain-on-failure' : 'off',
  screenshot: 'only-on-failure',
  locale: 'es-ES',
  timezoneId: 'Europe/Madrid',
},
```

- **`retries: 2` solo es aceptable porque `failOnFlakyTests: true`** convierte en fallo del run cualquier test que solo pasa en retry. Retries sin esa guarda esconden el defecto y estan prohibidos en este repo: un flaky es un fallo, no un pase barato.
- **`trace: 'retain-on-failure'`, no `on-first-retry`**: se conserva el trace del primer fallo aunque el retry luego pase. Con `on-first-retry` el artefacto del fallo original se pierde. Usar `on-first-retry` solo si el coste de tracing por test empieza a doler; nunca en los money paths.
- **`workers: 1` en CI** no es lentitud gratuita: 2 vCPU comparten dos browsers, el server Next y el build; los specs de game loop fallaban con un par distinto cada noche (medido 2026-09-15, 2 de 126, pares rotativos). Un fallo que cambia de identidad es contencion, no defecto — se corrige bajando paralelismo, nunca subiendo retries. Para forzar otro valor: `pnpm exec playwright test --workers=N`.

Fuente: https://playwright.dev/docs/trace-viewer · https://playwright.dev/docs/test-retries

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

### Camino agéntico — MCP, CLI, agents y trace (v1.62+)

El método de control programático/agentico es hoy MCP + CLI + agents bundleados (desde 1.62), no scripts ad-hoc:

```bash
# Playwright MCP server — controlar test suite / browser desde MCP protocol
npx playwright mcp

# Playwright CLI — control agentic desde CLI
npx playwright cli

# Generar agent definitions (planner/generator/healer) para el framework de IA en uso
npx playwright init-agents --loop=claude   # también: vscode, opencode — ver references
```

- **Test Agents** (planner/generator/healer): `init-agents` genera definitions por modelo; el agente explora la app, genera tests y repara fallos. Para CryptoDuels: adaptar los fixtures Web3 manualmente post-generación (los agents no conocen el mock `window.ethereum` del repo). Detalle en [references/playwright-1-60-1-62-novedades-y-breakin.md](references/playwright-1-60-1-62-novedades-y-breakin.md).
- **WebMCP** (v1.64): `page.webmcp()` / `frame.webmcp()` testean los tools que la página registra; Playwright MCP los expone como `webmcp_<tool>` (opt-out `--no-webmcp`). Relevante para el Agentation toolbar y cualquier tool que el frontend registre.
- **Trace CLI y agentic video receipts**: el trace viewer se opera desde CLI y los runs agénticos dejan video receipts como evidencia del run. Fuente: https://playwright.dev/docs/release-notes
- **`locator.normalize()`**: normaliza el locator para comparaciones contra aria snapshots. Fuente: https://playwright.dev/docs/release-notes
- **`toMatchAriaSnapshot` sobre `Page`**: aserta el tree accesible desde el objeto `page`. Fuente: https://playwright.dev/docs/release-notes

Integrar con el flow de agent-browser cuando sea necesario: el director prefiere agent-browser para QA visual ad-hoc; este stack se usa para el control agéntico de test runs reproducibles.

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

// ❌ fontSize DEPRECATO (v1.64) — usar style CSS in-line
// video: { size: { width: 1280, height: 720 }, fontSize: 12 }  ❌
// video: { size: { width: 1280, height: 720 }, style: 'font-size: 12px; background: rgba(0,0,0,0.6)' } ✅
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

> **Convencion del repo**: `apps/web/e2e/fixtures/web3.ts` exporta las fixtures como funciones sueltas (`mockWalletFixture`, `authedContextFixture`, `rpcInterceptorFixture`) y el `test` extendido vive en `fixtures.extend.spec.ts`, porque el parser estatico de Playwright rechaza `base.extend` en un archivo que no puede resolver. Al añadir una fixture nueva: funcion pura + su spec, no `extend` suelto.
>
> **chainId**: no hardcodear hex. Fuente unica `packages/shared/src/constants/addresses.ts` (Ronin mainnet `2020` → `0x7e4`; Saigon `202601`).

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

### Accesibilidad — axe-core 4.14.x con `@axe-core/playwright`

Patron vivo: `apps/web/e2e/a11y.spec.ts` y `routes.spec.ts` usan `@axe-core/playwright` (`^4.14.0` en `apps/web/package.json`), no `page.accessibility` (eliminado en 1.57).

```typescript
import AxeBuilder from '@axe-core/playwright';

await page.emulateMedia({ reducedMotion: 'reduce' }); // congela GSAP/Framer antes del scan
const results = await new AxeBuilder({ page })
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  .analyze();
const criticalOrSerious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
expect(criticalOrSerious).toHaveLength(0); // floor de severidad, no zero-violations
```

- **axe-core 4.14.0 activa por defecto `label-content-name-mismatch`**: el conteo de violaciones sube sin tocar la UI. Con floor de severidad, revisar si entra como `serious` antes de subir la version. Fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0
- **4.14.1 corrige falsos positivos** (`empty-table-header`, `link-in-text-block`, `target-size`, `aria-valid-attr-value`) y posiciona bien elementos `absolute`/`fixed` en `color-contrast`/`target-size` — resultados pueden moverse en ambas direcciones. Fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1
- **`page.emulateMedia({ reducedMotion: 'reduce' })` es obligatorio antes del scan** en páginas con animación de entrada: un scan sobre un elemento animado mide opacidad/contraste intermedios y produce violaciones fantasma.

---

## Playwright 1.64.1 (Oct 2026) — Features nuevas

1.64.1 es la version estable actual (2026-10-14). No introduce breaking changes ni nuevas features respecto a 1.64.0 — incluye bugfixes y mejoras menores. Ver [release notes](https://github.com/microsoft/playwright/releases/tag/v1.64.1).

---

## Playwright 1.64.0 (Oct 2026) — Features anteriores

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **WebMCP** (`page.webmcp()` / `frame.webmcp()`) | Testear tools que la página registra vía la API experimental WebMCP. Playwright MCP los expone como `webmcp_<tool>`. Opt-out: `--no-webmcp`. playwright-cli: `webmcp-list` / `webmcp-call`. Relevante para integración con agent-browser (Agentation toolbar registra tools via WebMCP — ver [agent-browser](../agent-browser/)). |
| **Video `style` CSS** (reemplaza `fontSize`) | CSS in-line para personalizar point/highlight/title en videos: `video: { style: 'font-size: 12px; background: rgba(0,0,0,0.6)' }`. `fontSize` ahora DEPRECATO. Ideal para grabar duel flows en CI con tipografía legible. |
| **Video `fps` custom** | Control de framerate en video config: `video: { fps: 15 }`. Reducir framerate para archivos mas pequeños en CI. |
| **`testProject.default`** | Proyectos configurados pero sin ejecutarse por defecto. Ideal para setup mobile-vs-desktop: definir project mobile con `{ testMatch: '*.mobile.spec.ts' }` y `{ default: true }` para no ejecutar mobile si no se quiere. |
| **Video `on-first-failure`** | Nuevo mode: video solo se graba al primer fallo, no en retries. Reduce artefactos en CI sin perder debug capability. |

> **BREAKING note**: `fontSize` en video config es DEPRECATO en 1.64.0 — migrar a `style` CSS. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

---

## Playwright 1.65.1 (Nov 2026) — Ultima estable

1.65.1 (2026-11-13) es patch: 2 bugfixes, sin features ni breaking changes — clase decorada con campo `static` bajo `useDefineForClassFields: false` (#43936) y columna de test location bajo Bun 1.4.4 (#43934). El repo pinea 1.65.0 exacto; subir a 1.65.1 es seguro y no requiere cambios. Ver [release notes](https://github.com/microsoft/playwright/releases/tag/v1.65.1). Seguridad: GHSA-7mvr-c777-76hp (high) afecta a `< 1.55.1` → NO alcanza ni 1.65.0 ni 1.65.1 (https://github.com/advisories/GHSA-7mvr-c777-76hp).

## Playwright 1.65.0 (Nov 2026) — Estable con notable changes

1.65.0 (2026-11-05) trae 10 notable changes (la lista oficial completa; antes esta skill decia 7) y nuevas features. Ver [release notes](https://github.com/microsoft/playwright/releases/tag/v1.65.0).

### Breaking changes 1.65

| Cambio | Impacto CryptoDuels | Mitigacion |
|--------|---------------------|------------|
| **TypeScript `useDefineForClassFields`**: se respeta el flag. Inicializadores que leen params del constructor fallan. | Si los fixtures o tests usan class fields que acceden a `this` o params del constructor en el inicializador, fallaran. Reemplazar con asignacion en `constructor()`. | Revisar fixtures de test que usen class fields con `this` en inicializadores. |
| **Acciones esperan `inert`**: `locator.click()` timeout si el elemento tiene `inert`. | Botones con `inert` (ej. loading, disabled visual) ya no se pueden clickar. Tests que intentan interactuar con botones en estado `inert` fallaran. | Verificar que elementos interactivos no tengan `inert` durante la interaccion. Usar `locator.isEnabled()` antes de interactuar. |
| **Cookie matching RFC 6265**: `browserContext.cookies()` ya no retorna host-only cookies para subdominios. | Si los tests verifican cookies de subdominios, el comportamiento cambia. Solo se retornan cookies cuyo domain coincide exactamente. | Si los tests de CryptoDuels verifican cookies, ajustar expectations al RFC 6265 estricto. |
| **Proxy credentials**: ya no se envían a websites. | Si se usan proxies en tests, las credenciales ya no se envian a los sites. No afecta tests sin proxy. | Si se requiere proxy, verificar que las credenciales no sean necesarias por los tests. |
| **Texto no renderizado excluido de aria snapshots y accessible names**. | **CRITICO**: `getByRole()` con `name` y `ariaSnapshot()` pueden cambiar resultados si hay texto oculto en shadow DOM o slots. Revisar tests que dependen de nombres accesibles con texto oculto. | Revisar todos los `getByRole` con `name` en tests que usan shadow DOM, slots o texto oculto. `ariaSnapshot()` sera mas estricto. |
| **CSS/SCSS imports en tests**: ahora se cargan como módulos vacíos (antes se removían). El archivo DEBE existir. | Si los tests importan CSS/SCSS de archivos que no existen, fallaran en runtime. El archivo debe existir (puede estar vacio). | Asegurarse que todos los archivos importados en tests existan. Crear archivos vacíos si es necesario. |
| **Sharded run**: falla con "No tests found" si ningún shard tiene tests. `--pass-with-no-tests` para permitir. | En CI con sharding, si un shard no tiene tests asignados, el shard falla. | Usar `--pass-with-no-tests` en CI sharded. Revisar configuracion de sharding en GitHub Actions. |
| **`params` en `APIRequestContext`**: valores string y `URLSearchParams` se AGREGAN a la query que la URL ya tiene, en vez de reemplazarla. | Tests de API con query preexistente cambian de resultado. | Revisar los `request.get('...?x=1', { params: { y: 2 } })` que esperaban reemplazo. |
| **Blob reporter**: vuelve a borrar el contenido de su directorio de salida antes de escribir (1.64 lo conservaba). | Artefactos de runs anteriores ya no quedan mezclados en el report. | No archivar nada manualmente en ese directorio entre runs. |
| **Test locations de llamadas importadas en CommonJS**: apuntan al inicio del callee (`a.spec.ts:3:7`) igual que en ESM. | Lineas citadas en HTML report / docs se mueven. | Recalibrar lineas si alguna captura las cita. |

**Entorno (anuncio de la release)**: Playwright deja de testear Node 20 — usar **22, 24 o 26** (repo: `engines: node 24.x`, `pnpm env`). Las imagenes Docker oficiales pasan a Node 26 aunque el runner local siga en 24. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.65.0

### Nuevas features 1.65

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| **`failures` reporter** | `--reporter=failures`: imprime solo fallos y retries con exito. Ideal para revisar rapidamente los tests problematicos en CI sin revisar todo el reporte. |
| **`lock: '-exclusive-'`** | Test que corre solo sin concurrentes (diferente de test locks por nombre). Util para tests que no pueden correr en paralelo por restricciones de infra (ej. tests de VRF). |
| **`cdpSession.send()` con `timeout` y `signal`** | Control CDP directo con timeout y AbortSignal. Util para debugging avanzado de tests Web3 y operaciones CDP con limites de tiempo. |
| **`test.skip()`/`test.fail()` solo con descripcion** | `test.skip('razon')` sin funcion callback. Mas limpio para skips condicionales sin necesidad de funcion vacia. |

## Playwright 1.64.x (Oct 2026) — Notas adicionales

1.64.x introduce cambios que pueden afectar tests existentes:

- **`--update-snapshots=missing` ahora PASA el run**: peligroso en CI. Verifica que no se use este flag en pipelines CI. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **Iframes ocultos: elementos dentro cuentan como hidden**: si los tests verifican elementos dentro de iframes ocultos, pueden pasar a ser considerados hidden. Ajustar selectors o visibilidad de iframes en tests. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0
- **`screen` en device descriptors**: `window.screen` cambia con emulacion. Si los tests usan `window.screen` dimensions en page scripts, ajustar expectations. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

> **BREAKING note**: `fontSize` en video config es DEPRECATO — migrar a `style` CSS. Fuente: https://github.com/microsoft/playwright/releases/tag/v1.64.0

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/playwright-1-60-1-62-novedades-y-breakin.md`](references/playwright-1-60-1-62-novedades-y-breakin.md): Playwright 1.60–1.65 — Novedades y breaking changes, Guia de referencia por actividad, Quick decision tree, Validacion de tests, Skills relacionados.
