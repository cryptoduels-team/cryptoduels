# Playwright 1.59+ — Features avanzadas y Web3 (CryptoDuels)

> Verificado: 2026-05-15. Playwright **1.59.1+** (estable — pinear, NO usar 1.59.0 por regression en Windows).

Cubre las novedades v1.59 (Apr 2026), Synpress para wallets reales, best practices de `storageState` para SIWE, y accesibilidad con axe-core. Para patterns generales y decision agent-browser vs Playwright, ver `../SKILL.md`.

## Pin obligatorio (Windows)

Usar `"@playwright/test": "1.59.1"` (NO `^1.59.0` ni rangos abiertos). v1.59.0 tiene una regression conocida en Windows que afecta primer run de CI. Si el equipo trabaja en Windows (caso CryptoDuels) este pin es CRITICO.

```json
// package.json
{
  "devDependencies": {
    "@playwright/test": "1.59.1"
  }
}
```

## Screencast API (v1.59) — alternativa moderna a recordVideo

`page.screencast` ofrece control programatico de inicio/parada de video, util para capturar SOLO el momento del bug en lugar del test completo.

```typescript
test('capturar duelo desde matchmaking', async ({ page }) => {
  await page.goto('/lobby');
  await page.getByRole('button', { name: /buscar duelo/i }).click();

  // Iniciar grabacion al entrar al duelo
  const screencast = await page.screencast({ path: 'duel-flow.webm' });
  await page.waitForURL(/\/duel\//);
  await expect(page.getByText(/duelo iniciado/i)).toBeVisible();
  await screencast.stop();
});
```

Alternativa al viejo `recordVideo` cuando solo interesa una porcion del test, NO toda la sesion. Reduce drasticamente tamano de artefactos en CI.

## browser.bind() — sesiones compartidas Playwright + agent-browser (v1.59)

Permite que `npx playwright` y MCP/CLI compartan una unica instancia del browser. **Caso CryptoDuels**: el director quiere debuggear con agent-browser (CDP 9222) un test Playwright que esta corriendo. `browser.bind()` evita abrir dos browsers separados.

```typescript
import { chromium } from '@playwright/test';

// Conectar a la misma instancia que esta usando agent-browser
const browser = await chromium.bind({ endpointURL: 'http://localhost:9222' });
// El test se ejecuta en la sesion ya abierta del director
```

## CLI debugger y trace analysis (v1.59)

Dos comandos nuevos pensados para coding agents:

```bash
# Debug interactivo desde CLI sin UI
pnpm exec playwright test --debug=cli

# Analizar trace desde CLI (no requiere abrir Trace Viewer GUI)
pnpm exec playwright trace test-results/.../trace.zip
```

Util cuando Claude Code/sub-agents necesitan inspeccionar traces sin abrir browser.

## Async disposables — `await using` (v1.59)

Browser contexts y pages se cierran automaticamente al salir del scope:

```typescript
test('cleanup automatico', async ({ browser }) => {
  await using context = await browser.newContext();
  await using page = await context.newPage();
  await page.goto('/lobby');
  // No hace falta context.close() / page.close()
});
```

Reduce flakiness por contextos olvidados (problema comun en tests de CryptoDuels que abren multiples contexts para 2 jugadores).

## setStorageState() runtime (v1.59)

Previo a v1.59, storageState solo se cargaba en `newContext()`. Ahora se puede setear en runtime:

```typescript
await context.setStorageState({ cookies: [...], origins: [...] });
```

Util para CryptoDuels: cambiar de Player A a Player B en el mismo context durante un test multi-usuario sin tener que crear contexts nuevos.

## storageState con IndexedDB (v1.51+, relevante para SIWE)

CRITICAL para CryptoDuels: las sesiones SIWE pueden almacenar tokens en IndexedDB (segun la implementacion de tanto-widget). El default de `storageState` NO incluye IndexedDB:

```typescript
// auth.setup.ts — guardar IndexedDB tambien
import { test as setup } from '@playwright/test';
import path from 'path';

const authFile = path.join(__dirname, '../playwright/.auth/user.json');

setup('authenticate SIWE', async ({ page }) => {
  await page.goto('/');
  // ... flujo SIWE: connect wallet, sign nonce, verify
  await page.context().storageState({
    path: authFile,
    indexedDB: true, // CRITICO si tanto-widget usa IndexedDB
  });
});
```

## storageState IndexedDB — bug conocido v1.51.1

Si `storageState({ indexedDB: true })` lanza `Error: Unable to serialize IndexedDB: Failed to execute 'transaction' on 'IDBDatabase': The storeNames parameter was empty`, es un bug de v1.51.1 cuando la DB de auth tiene stores vacíos (ej: autenticación con Firebase o wallet no inicializada). Workaround: asegurarse de que el flujo SIWE se complete al 100% (incluyendo la primera transacción que inicializa el store) ANTES de llamar `storageState()`. Si el problema persiste, envolver en try/catch y hacer fallback a storageState sin `indexedDB`.

---

## failOnFlakyTests (v1.58)

Falla el CI si algun test es flaky (pasa tras retry). Activar SIEMPRE en CI:

```typescript
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  failOnFlakyTests: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
});
```

## toContainClass (v1.58)

Nueva assertion para verificar clases CSS sin depender del orden:

```typescript
const tierButton = page.getByTestId('tier-5-usdc');
await expect(tierButton).toContainClass('bg-primary text-primary-foreground');

// Funciona independientemente del orden de clases en el DOM
await expect(tierButton).toContainClass('text-primary-foreground bg-primary');
```

## Chrome for Testing (v1.57+)

Desde v1.57, Playwright usa Chrome for Testing en vez de Chromium raw. Sin impacto funcional en tests existentes. El icono y titulo del browser cambian en modo headed.

```typescript
{
  name: 'Google Chrome',
  use: { ...devices['Desktop Chrome'], channel: 'chrome' },
}
```

## Playwright Agents (v1.56+)

Tres agentes AI integrados: **planner** (explora y genera test plan), **generator** (convierte plan en tests), **healer** (repara tests fallidos).

```bash
# Inicializar agentes para Claude Code
npx playwright init-agents --loop=claude
```

> **Nota CryptoDuels**: Los Playwright Agents son utiles para generar tests iniciales de flujos UI, pero los flujos Web3 (SIWE, wallet mock, USDC) requieren fixtures custom que los agentes no generan automaticamente. Usar agentes para el scaffolding y luego adaptar manualmente.

## Breaking changes 1.59

- macOS 14 WebKit support eliminado. CryptoDuels CI debe usar macOS 15+ o Linux runners para WebKit.
- `@playwright/experimental-ct-svelte` eliminado (no aplica a CryptoDuels — usamos React).
- (1.58) Removed `_react`, `_vue`, `:light` selectors.
- (1.58) Dropped Chromium extension manifest v2.

---

## Synpress — wallet real (alternativa al mock)

Cuando necesites tests E2E con MetaMask **real** (no mock de `window.ethereum`), Synpress es la opcion estandar de la industria Web3. Se monta sobre Playwright y cachea la wallet en `.cache-synpress/`.

> **Decision CryptoDuels**: por defecto usar el mock de `window.ethereum` (mas rapido, sin extension). Reservar Synpress SOLO para validar la integracion real con tanto-widget + Ronin Waypoint en un suite separado, ejecutado solo en releases.

```typescript
// synpress.config.ts (resumen)
import { defineWalletSetup } from '@synthetixio/synpress';
import { MetaMask } from '@synthetixio/synpress/playwright';

export default defineWalletSetup('test-password', async (context, walletPage) => {
  const metamask = new MetaMask(context, walletPage, 'test-password');
  await metamask.importWallet(process.env.SEED_PHRASE!);
  // Anadir red Ronin (mainnet 2020 / Saigon 202601)
  await metamask.addNetwork({
    name: 'Ronin Saigon',
    rpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
    chainId: 202601,
    symbol: 'RON',
  });
});
```

**Tradeoff**: Synpress es lento (arranca extension real) y "finicky". Vale la pena solo para casos donde el mock no representa el comportamiento real (ej: rejection de tx por usuario, multi-popup).

---

## Auth state best practices (storageState SIWE)

Para CryptoDuels, la auth SIWE es costosa (firmar nonce, ida-y-vuelta con backend). NUNCA repetir el flujo en cada test:

```typescript
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  projects: [
    // 1. Setup project: corre auth.setup.ts UNA vez
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    // 2. Tests reusan auth state guardado
    {
      name: 'authenticated',
      use: { storageState: 'playwright/.auth/user.json' },
      dependencies: ['setup'],
    },
  ],
});
```

**Reglas obligatorias**:

1. Crear `playwright/.auth/` y agregar a `.gitignore`. NUNCA commitear archivos de estado.
2. Esperar al final del flujo (URL final, evento) ANTES de llamar `storageState()`.
3. Para tests paralelos: usar `testInfo.parallelIndex` para auth-per-worker (cada worker con su propia wallet).
4. Borrar estado expirado antes de runs largos (Redis TTL del nonce SIWE = 5 min).
5. Si tanto-widget guarda en IndexedDB, **agregar `indexedDB: true`** a `storageState()`.

---

## Accesibilidad — @axe-core/playwright

Activar en TODA ruta critica (lobby, deposit, duel, withdraw). axe captura ~30-40% de violaciones WCAG — es el FLOOR, NO el ceiling. Combinar con tests manuales y QA visual via agent-browser.

```typescript
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('lobby cumple WCAG 2.2 AA', async ({ page }) => {
  await page.goto('/lobby');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
```

Para violaciones conocidas pendientes de fix: `AxeBuilder.exclude(selector)` o `disableRules([id])` con TODO + ticket.

## Fuentes

- [Playwright release notes](https://playwright.dev/docs/release-notes)
- [Playwright 1.59 release - testdino](https://testdino.com/blog/playwright-release-guide/)
- [What's new Playwright 1.59 - bug0](https://bug0.com/blog/whats-new-playwright-1-59)
- [Synpress (synthetixio)](https://github.com/synthetixio/synpress)
- [Playwright Authentication docs](https://playwright.dev/docs/auth)
- [Playwright Accessibility testing](https://playwright.dev/docs/accessibility-testing)
