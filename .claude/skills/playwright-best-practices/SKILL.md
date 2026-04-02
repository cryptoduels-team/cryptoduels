---
name: playwright-best-practices
description: "Patrones Playwright para tests E2E en CryptoDuels: autenticacion SIWE, wallet mocking, flujos USDC, Web3 UI. Incluye decision agent-browser vs Playwright, POM, CI/CD, flaky tests, accesibilidad, y features v1.58+ (failOnFlakyTests, toContainClass, Chrome for Testing, Playwright Agents)."
license: MIT
metadata:
  author: currents.dev (adaptado para CryptoDuels)
  version: "2.0"
  stack: "Next.js 16.2, React 19, pnpm, Vitest (unit), Playwright (E2E)"
  related_skills:
    - e2e-testing-patterns
    - qa-visual
    - agent-browser
    - frontend-web3
    - siwe-authentication
---

> Verificado: 2026-04-02. Playwright 1.58.2 (estable). 1.58: Timeline/Speedboard en HTML report, `isLocal` CDP, JSON formatting en network panel. 1.57: Chrome for Testing, `webServer.wait` regex, removed `_react`/`_vue`/`:light` selectors. 1.56: Test Agents (planner/generator/healer). `browser.bind()` API para MCP/CLI.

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

| Escenario | Herramienta | Por que |
|-----------|-------------|---------|
| Verificar visualmente un cambio de UI | agent-browser | Feedback inmediato via CDP, sin escribir test |
| Smoke test rapido en dev | agent-browser | Mas rapido que escribir un spec completo |
| Responsive check (mobile/tablet) | agent-browser | Resize + screenshot interactivo |
| Captura de pantalla para documentacion | agent-browser | Output visual directo |
| Test E2E que debe correr en CI | **Playwright** | Reproducible, headless, paralelo |
| Regression test permanente | **Playwright** | Se commitea, corre en cada PR |
| Test multi-usuario (2 jugadores en duelo) | **Playwright** | Multiples browser contexts controlados |
| Flujo completo connect -> deposit -> duel -> withdraw | **Playwright** | Assertions tipadas, retry automatico |
| Accesibilidad automatizada (axe-core) | **Playwright** | Integracion @axe-core/playwright |
| Visual regression con snapshots | **Playwright** | toHaveScreenshot() con threshold |
| Performance budgets / Web Vitals | **Playwright** | Lighthouse integration en CI |

**Regla general**: agent-browser para exploracion y QA visual ad-hoc. Playwright para tests que deben ser reproducibles y automatizados.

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

## Playwright v1.58+ — Novedades relevantes

### failOnFlakyTests (v1.58)

Falla el CI si algun test es flaky (pasa tras retry). Activar SIEMPRE en CI:

```typescript
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  failOnFlakyTests: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
});
```

### toContainClass (v1.58)

Nueva assertion para verificar clases CSS sin depender del orden:

```typescript
// Verificar estado visual de un componente
const tierButton = page.getByTestId('tier-5-usdc');
await expect(tierButton).toContainClass('bg-primary text-primary-foreground');

// Funciona independientemente del orden de clases en el DOM
await expect(tierButton).toContainClass('text-primary-foreground bg-primary');
```

### Chrome for Testing (v1.57+)

Desde v1.57, Playwright usa Chrome for Testing en vez de Chromium raw. Sin impacto funcional en tests existentes. El icono y titulo del browser cambian en modo headed.

```typescript
// Para branded Chrome en config (opcional, Playwright ya lo usa por defecto)
{
  name: 'Google Chrome',
  use: { ...devices['Desktop Chrome'], channel: 'chrome' },
}
```

### Playwright Agents (v1.58)

Tres agentes AI integrados: **planner** (explora y genera test plan), **generator** (convierte plan en tests), **healer** (repara tests fallidos). Para CryptoDuels:

```bash
# Inicializar agentes para Claude Code
npx playwright init-agents --loop=claude
```

Los agentes generan archivos de definicion que se pueden usar con Claude Code subagents para generar y mantener tests automaticamente.

> **Nota CryptoDuels**: Los Playwright Agents son utiles para generar tests iniciales de flujos UI, pero los flujos Web3 (SIWE, wallet mock, USDC) requieren fixtures custom que los agentes no generan automaticamente. Usar agentes para el scaffolding y luego adaptar manualmente.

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
