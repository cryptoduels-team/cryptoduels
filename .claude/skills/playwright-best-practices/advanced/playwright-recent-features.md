# Playwright — Features recientes y Web3 (CryptoDuels)

> Verificado: 2026-05-29. Última estable: **v1.61.0**. Pinear `1.61.0` en Windows (v1.59.0 tiene regression conocida en CI; usar mínimo `1.59.1` si no puedes subir a v1.61). v1.62 en desarrollo activo — no usar builds canary en producción.

Cubre las novedades v1.61 (May 2026), v1.60 (May 2026) y v1.59 (Apr 2026), Synpress para wallets reales, best practices de `storageState` para SIWE, y accesibilidad con axe-core. Para patterns generales y decisión agent-browser vs Playwright, ver `../SKILL.md`.

## v1.61 — Novedades (May 2026)

### page.consoleMessages() / page.pageErrors() / page.requests()

Tres nuevos métodos para inspeccionar el estado reciente de la página sin necesidad de listeners previos:

```typescript
// Obtener los últimos mensajes de consola (máx. 200) — útil para debugging post-fallo
const msgs = await page.consoleMessages();
// Por defecto devuelve mensajes desde la última navegación; pasar { filter: 'all' } para todos

// Errores no capturados (máx. 200)
const errors = await page.pageErrors();

// Últimas requests de red (máx. 100) — trade-off: memoria vs. detalle
const requests = await page.requests();
// IMPORTANTE: acceder inmediatamente — las requests se reciclan para evitar memory leaks
```

**Caso CryptoDuels**: tras un fallo en un test de depósito USDC, usar `page.consoleMessages({ filter: 'all' })` para ver si el RPC devolvió un error que no llegó a una assertion.

### --test-list / --test-list-invert CLI

Nuevos flags para especificar manualmente qué tests correr desde un archivo de texto:

```bash
# Correr solo los tests listados en un archivo
pnpm exec playwright test --test-list=tests-to-run.txt

# Correr todos los tests EXCEPTO los listados
pnpm exec playwright test --test-list-invert=tests-to-skip.txt
```

**Caso CryptoDuels**: útil para correr solo los tests de un área afectada tras un hotfix, sin tener que editar la config.

### HTML Reporter — mergeFiles

Nueva opción `mergeFiles` en el reporter HTML y en UI Mode para colapsar test-files y describe-blocks en una lista unificada. Facilita la revisión cuando hay muchos archivos de test:

```typescript
// playwright.config.ts
export default defineConfig({
  reporter: [['html', { mergeFiles: true }]],
});
```

### Breaking change v1.61: macOS 13 WebKit eliminado

Soporte para WebKit en macOS 13 eliminado. Si tus runners de CI usan macOS 13, debes:
- Actualizar a macOS 14+ o usar runners Linux para WebKit
- O mantener `@playwright/test@1.60.0` hasta poder actualizar el runner

(En v1.59 ya se había eliminado soporte para macOS 14 WebKit — la tendencia es requerir macOS 15+ para WebKit.)

---

## Pin de versión (Windows)

Usar `"@playwright/test": "1.61.0"` (última estable, sin caret). En Windows, **nunca** usar `^1.59.0` — v1.59.0 tiene una regression conocida en primer run de CI. Si no puedes subir a v1.61, el mínimo seguro es `1.59.1`.

```json
// package.json
{
  "devDependencies": {
    "@playwright/test": "1.61.0"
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

---

## v1.60 — Novedades relevantes para CryptoDuels (May 2026)

### tracing.startHar() — capturar llamadas RPC durante flujos USDC

HAR recording es ahora una API de primer nivel en `tracing`, compatible con `await using`. Muy útil para capturar y depurar las llamadas JSON-RPC durante un flujo de depósito o retirada USDC: el HAR incluye la request, response, y timing real de la red.

```typescript
test('deposito USDC — HAR de llamadas RPC', async ({ context, page }) => {
  // Captura el tráfico de red completo en un archivo HAR
  await using har = await context.tracing.startHar('usdc-deposit.har', {
    urlFilter: '**/api/rpc',
  });

  await page.goto('/deposit');
  await page.getByRole('spinbutton', { name: /cantidad/i }).fill('10');
  await page.getByRole('button', { name: /aprobar usdc/i }).click();
  await expect(page.getByText(/depósito confirmado/i)).toBeVisible();
  // har.stop() se llama automáticamente al salir del scope (await using)
});
```

**Cuándo usarlo**: cuando un test de USDC falla intermitentemente y necesitas ver si el RPC devolvió un error silencioso. El HAR es más rico que un `page.route()` log manual.

---

### test.abort() — abortar si el nonce SIWE expira

Nueva API que aborta el test desde cualquier fixture, hook o `page.route()` handler. Útil para CryptoDuels: el nonce SIWE tiene TTL de 5 minutos (Redis). Si detectas que expiró, aborta limpiamente en lugar de dejar el test colgado hasta timeout.

```typescript
// fixtures/web3.ts
import { test as base } from '@playwright/test';

export const test = base.extend({
  authenticatedContext: async ({ browser }, use, testInfo) => {
    const context = await browser.newContext();

    // Verificar TTL del nonce antes de empezar
    const nonceAge = Date.now() - lastNonceFetchedAt;
    if (nonceAge > 4 * 60 * 1000) {
      // Nonce a punto de expirar — abortar en lugar de timeout silencioso
      await testInfo.abort('Nonce SIWE expirado — re-ejecutar test');
      return;
    }

    await use(context);
    await context.close();
  },
});
```

---

### ARIA snapshots — posicionamiento para agent-browser e IA

`locator.ariaSnapshot({ boxes: true })` incluye bounding boxes de cada elemento. Útil para que un agente IA (o agent-browser) pueda clicar en el lugar exacto de un modal de wallet sin depender de coordenadas fijas.

```typescript
// Obtener snapshot del modal de wallet con posiciones para IA
const snapshot = await page.locator('[data-testid="wallet-modal"]')
  .ariaSnapshot({ mode: 'ai', boxes: true });

// El snapshot incluye: role, name, ref (e.g. [ref=e2]), y [box=x,y,w,h]
// Usar refs para re-localizar el elemento en la misma página sin re-snapshot
```

**Importante**: los `ref` son estables dentro de un snapshot pero se invalidan con cada navegación. Re-hacer `ariaSnapshot()` tras cada `page.goto()`.

`expect(page).toMatchAriaSnapshot()` ahora acepta también un `Page` (antes solo `Locator`). Permite hacer snapshot de toda la página de una vez.

---

### locator.describe() — trazas más legibles en el Trace Viewer

Añade una etiqueta descriptiva a un locator, visible en el Trace Viewer y los reportes HTML. Especialmente útil en POM para identificar qué acción falló sin tener que leer el selector completo.

```typescript
// En un Page Object de CryptoDuels:
readonly connectButton = this.page
  .getByRole('button', { name: /conectar wallet/i })
  .describe('Botón conectar wallet (header)');

readonly vaultBalance = this.page
  .getByTestId('vault-balance')
  .describe('Saldo USDC en vault');
```

---

### Playwright MCP — tercer modo de automatización

Playwright MCP (`@playwright/mcp`) expone el browser a agentes IA a través de snapshots del árbol de accesibilidad, sin necesidad de vision models ni screenshots.

**Jerarquía de herramientas para CryptoDuels** (por orden de preferencia):

| Herramienta | Cuándo usar | Por qué |
|-------------|-------------|---------|
| **agent-browser CDP 9222** | QA visual, smoke, responsive, capturas | Feedback inmediato, reutiliza sesión activa del director |
| **Playwright MCP** | Navegación IA basada en accesibilidad, cuando se necesita más estructura que CDP | Sin vision model, tree-based |
| **Playwright directo** | Tests CI/CD reproducibles, multi-context, SIWE mock | Autocontenido, headless, paralelo |

```json
// claude_desktop_config.json (o settings.json de Claude Code)
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["@playwright/mcp@latest"]
    }
  }
}
```

Para workflows agentic en CI sin display: usar `--port 9999` con HTTP transport.
Docs: [playwright.dev/docs/getting-started-mcp](https://playwright.dev/docs/getting-started-mcp)

---

### Otros cambios v1.60

- `testConfig.updateSnapshots: 'changed'` — nuevo valor que actualiza SOLO los snapshots que cambiaron (antes `'all'` actualizaba todos). Usar `'changed'` en CI para evitar sobreescrituras masivas.
- `testInfoError.errorContext` — cuando falla un `expect()`, el reporte incluye el aria snapshot del elemento en ese momento. Sin coste extra, activado por defecto.
- `expect(locator).toBeEditable()` ahora lanza si el elemento no es un input/select/textarea editable. Revisar tests existentes que usasen `toBeEditable()` en `<div contenteditable>`.

---

## Fuentes

- [Playwright release notes](https://playwright.dev/docs/release-notes)
- [Playwright GitHub releases](https://github.com/microsoft/playwright/releases)
- [Playwright v1.60.0 GitHub release](https://github.com/microsoft/playwright/releases/tag/v1.60.0)
- [Playwright MCP docs](https://playwright.dev/docs/getting-started-mcp)
- [Playwright Aria Snapshots](https://playwright.dev/docs/aria-snapshots)
- [Playwright Clock API](https://playwright.dev/docs/api/class-clock)
- [Synpress (synthetixio)](https://github.com/synthetixio/synpress)
- [Playwright Authentication docs](https://playwright.dev/docs/auth)
- [Playwright Accessibility testing](https://playwright.dev/docs/accessibility-testing)
