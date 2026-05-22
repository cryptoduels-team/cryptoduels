# Anti-Flaky Patterns 2026 — Detailed Reference

> Companion to `SKILL.md § Anti-Flaky Patterns 2026 (resumen)`.
> Aplica a CryptoDuels: tests E2E del flujo connect→deposit→duel→withdraw deben ser deterministas en CI (mock viem/RPC, MockVRFCoordinator, sin tx reales).

## Regla del 5-10 (validación senior)

Antes de **clonar** un patrón de test al resto del suite, ejecutalo 5-10 veces y comprueba que pasa siempre. Un test que pasa una vez NO es estable. Aplica especialmente al `duel-lifecycle.spec.ts` por dependencia de VRF + matchmaking + WS.

```bash
# Validacion rapida — 10 corridas seguidas, fallar al primer error
npx playwright test duel-lifecycle.spec.ts --repeat-each=10 --max-failures=1
```

## Trace mode para flaky (nuevo en 2026)

`trace: 'on-first-retry'` solo guarda 1 trace. Si tu test pasa al retry y falla en CI, no podes comparar. El nuevo modo retiene **TODOS los attempts** cuando alguno falla:

```typescript
// playwright.config.ts — comparar passing vs failing retry
use: {
  trace: { mode: 'on-all-retries', screenshots: true, snapshots: true, sources: true },
}
// Para CryptoDuels: usar este modo SOLO en duel-lifecycle.spec.ts y withdraw.spec.ts (VRF timing variable)
// Para el resto del suite: 'on-first-retry' sigue siendo lo correcto (storage)
```

Diff entre traces revela: timing de red, elementos faltantes, race conditions VRF callback vs UI render.

## Network Mocking maduro (CryptoDuels: viem mock)

CryptoDuels NUNCA debe ejecutar tx reales en CI. Mock viem RPC con `page.route()` + fixture JSON versionado:

```typescript
// tests/e2e/fixtures/ronin-rpc.ts — mock determinista del RPC
import { test as base } from '@playwright/test';

const RPC_FIXTURES: Record<string, string> = {
  eth_chainId: '0x7e4', // 2020 mainnet, 0x31791 (202609) Saigon
  eth_blockNumber: '0x1234567',
  eth_getBalance: '0x56bc75e2d63100000', // 100 RON
  // USDC.balanceOf return — 6 decimales encoded
  eth_call: '0x0000000000000000000000000000000000000000000000000000000000989680', // 10 USDC
};

export const test = base.extend({
  page: async ({ page }, use) => {
    // CRITICO: fallback con route.continue() — sin esto los unmatched cuelgan el test
    await page.route(/saigon-archive\.roninchain\.com|api-gateway\.skymavis\.com/, async (route) => {
      const req = route.request();
      const body = req.postDataJSON?.();
      const method = body?.method;

      if (method && RPC_FIXTURES[method]) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result: RPC_FIXTURES[method] }),
        });
      }
      // Fallback obligatorio — NO dejar route sin handler
      return route.continue();
    });
    await use(page);
  },
});
```

### Reglas senior 2026 (consenso comunidad)

- **Fixtures fuera del test** (JSON versionado, no inline). Cuando cambia el contrato del API, mock + codigo en el mismo PR.
- **Fallback obligatorio**: cualquier route sin handler → `route.continue()`. Sin esto, el request cuelga 30s y el error es inutil.
- **Mock drift monitor**: 1 vez/semana correr subset E2E contra Saigon real para verificar que mocks reflejan el chain.
- **`serviceWorkers: 'block'`** en `browser.newContext()` cuando faltan eventos de network — Serwist (PWA) intercepta antes que `page.route()`. CryptoDuels usa Serwist 9.5, **siempre bloquear SW en E2E**.

```typescript
// tests/e2e/fixtures/two-players.ts — añadir serviceWorkers block
const context = await browser.newContext({ serviceWorkers: 'block' });
```

- **HAR files** para escenarios complejos (WebSocket + REST mezclados). `page.routeFromHAR('./recordings/duel-flow.har')` reproduce trafico real.

```typescript
// 1. Grabar trafico real una vez (manual contra Saigon)
await context.routeFromHAR('./recordings/duel-flow.har', { update: true });

// 2. Reproducir en CI sin red
await context.routeFromHAR('./recordings/duel-flow.har', { update: false });
```

## v1.59 — agentic debugging para CryptoDuels

```bash
# Agente puede atacar tests fallidos via CLI
npx playwright test duel-lifecycle.spec.ts --debug=cli

# Genera agent files para Claude Code (loop nativo)
npx playwright init-agents --loop=claude

# Video receipts del E2E (con overlays de chapter titles)
# Util para PRs visuales del flow connect→deposit→duel→withdraw
```

```typescript
// Screencast con overlays — para PRs/demos del flujo de duelo
await page.screencast.start();
await page.screencast.showActions();
await page.screencast.showOverlay({ html: '<h1>Phase: Deposit USDC</h1>' });
// ... acciones de deposito ...
await page.screencast.hideOverlays();
await page.screencast.showOverlay({ html: '<h1>Phase: VRF Resolution</h1>' });
// ... acciones de duelo ...
await page.screencast.stop();
```

### `browser.bind()` — multi-agente debugging

Util cuando varios agentes (planner / generator / healer) deben ver el mismo navegador:

```typescript
const { endpoint } = await browser.bind('cryptoduels-debug-session', {
  workspaceDir: process.cwd(),
});
// Otro agente puede atacar:  playwright-cli attach cryptoduels-debug-session
```

## CryptoDuels — Reglas no-tx en CI (CRITICO)

1. **NEVER** correr E2E contra mainnet Ronin. Solo Saigon (testnet) o mock RPC.
2. **NEVER** usar wallets con fondos reales en CI. Generar wallets ephemeras por test (deterministicas desde seed conocido).
3. **MockVRFCoordinator** desplegado en Saigon es la unica forma sana de testear el flujo completo (real VRF: 3-12s timing variable rompe CI).
4. **WS interceptor antes de `page.goto()`** — Serwist puede precachear y romper la primera conexion WS si no se bloquea.
5. **trace `on-all-retries` solo** en `duel-lifecycle.spec.ts` y `withdraw.spec.ts` (los dos flujos con VRF + on-chain reads). El resto del suite: `on-first-retry`.

## AI-powered failure classification (direccion 2026)

Plataformas tipo Momentic, Endform, etc. agrupan trazas por root cause (selector breakage vs flaky timing vs bug real). No es necesario adoptar todavia, pero el HTML report v1.58+ ya incluye Timeline/Speedboard que permite hacer esta clasificacion manualmente. Para CryptoDuels (1 dev) basta con `trace: 'on-all-retries'` + revision manual del Speedboard tab.

## HAR como tracing API (introducido en v1.49)

`tracing.startHar()` / `tracing.stopHar()` exponen HAR recording como parte del tracing API con las mismas opciones que `recordHar` (`content`, `mode`, `urlFilter`). El retorno `Disposable` permite scope automatico con `await using`:

```typescript
// v1.60+ — scope HAR a un test step con await using
await test.step('Grabar trafico duel', async () => {
  await using _har = await context.tracing.startHar('./recordings/duel-flow.har');
  // ... acciones del duelo
}); // HAR se finaliza automaticamente al salir del scope
```

Util para grabar el flujo `connect → deposit → duel → withdraw` una vez contra Saigon real y luego reproducirlo en CI sin red (`context.routeFromHAR`).

---

## Wallet E2E — Tanto Widget y EVM providers

### Por que Synpress NO aplica a CryptoDuels

Synpress v4.1.1 soporta MetaMask y wallets que exponen extensiones de Chrome. **Tanto Widget (Sky Mavis)** es un embedded wallet que NO instala extension de browser — se renderiza como iframe/overlay dentro de la dApp. Synpress no puede controlarlo.

| Opcion | Soporta Tanto | Ronin chain | Sin extension | Veredicto |
|--------|--------------|-------------|---------------|-----------|
| Synpress v4 | No | Parcial | No | No aplica |
| `wallet-mock` (EIP-6963) | No — Tanto usa provider propio | Si (config) | Si | No aplica directamente |
| `headless-web3-provider` | Parcial | Si (custom RPC) | Si | Complejo |
| **Custom `page.addInitScript`** | **Si** | **Si** | **Si** | **Recomendado** |

### Patron recomendado: inyectar provider mock via `page.addInitScript()`

Tanto Widget detecta `window.ronin.provider` o `window.ethereum` al montar. Inyectar un mock antes de que la pagina cargue intercepta la deteccion:

```typescript
// tests/e2e/fixtures/tanto-provider-mock.ts
import { test as base, type BrowserContext } from '@playwright/test';
import { E2E_CONFIG } from '../env';

/**
 * Inyecta un provider EVM mock compatible con Tanto Widget.
 * DEBE llamarse ANTES de page.goto().
 *
 * El mock implementa el subconjunto de EIP-1193 que CryptoDuels usa:
 * eth_accounts, eth_requestAccounts, eth_chainId, personal_sign,
 * eth_sendTransaction (retorna txHash prefijado 0xe2e...).
 */
export async function injectTantoMock(
  context: BrowserContext,
  opts: { address: string; privateKey: string; chainId: number },
): Promise<void> {
  await context.addInitScript(
    ({ address, chainId }: { address: string; chainId: number }) => {
      const mockProvider = {
        isRonin: true,
        selectedAddress: address,
        chainId: `0x${chainId.toString(16)}`,
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          switch (method) {
            case 'eth_accounts':
            case 'eth_requestAccounts':
              return [address];
            case 'eth_chainId':
              return `0x${chainId.toString(16)}`;
            case 'personal_sign':
              // Firma determinista para tests — NO usar en produccion
              return '0x' + '1'.repeat(130);
            case 'eth_sendTransaction':
              // Retorna txHash falso — el frontend debe esperar confirmacion on-chain
              return '0xe2e' + Math.random().toString(16).slice(2).padEnd(61, '0');
            default:
              throw new Error(`[TantoMock] Metodo no implementado: ${method}`);
          }
        },
        on: () => {},
        removeListener: () => {},
      };

      // Tanto Widget busca window.ronin.provider (EIP-1193 en Ronin)
      (window as any).ronin = { provider: mockProvider };
      // Wagmi v2 / viem detectan window.ethereum como fallback
      (window as any).ethereum = mockProvider;
    },
    { address: opts.address, chainId: opts.chainId },
  );
}

export const test = base.extend({
  page: async ({ browser }, use) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await injectTantoMock(context, {
      address: E2E_CONFIG.PLAYER_A_KEY.slice(0, 42), // derivar en produccion via viem
      privateKey: E2E_CONFIG.PLAYER_A_KEY,
      chainId: 2021, // Saigon testnet
    });
    await use(page);
    await context.close();
  },
});
```

**Limitaciones del mock**: no valida firmas reales ni ejecuta txs — solo simula el handshake de conexion. Para tests del flujo `deposit` completo, combinar con `MockVRFCoordinator` + viem RPC mock.

---

### Patron alternativo: wallet-bridge sidecar (tests de integración)

Los tests en `apps/web/e2e-integration/` usan un patrón distinto al `addInitScript` directo: un **sidecar HTTP** (`wallet-bridge.ts`) arrancado por `globalSetup` que actúa como proxy JSON-RPC para la clave privada del jugador. El provider inyectado en el browser hace `fetch` al sidecar en vez de firmar inline.

**Cuándo usar cada patrón:**

| Patrón | Dónde | Cuándo |
|--------|-------|--------|
| `addInitScript` directo (tanto-provider-mock) | `e2e/` (unit E2E) | Handshake de conexión, sin tx reales |
| wallet-bridge sidecar | `e2e-integration/` | Flujo completo con tx reales en hardhat local |

**Gotcha crítico — `resetBridgeApproval` antes de cada spec:**

El sidecar mantiene `hasUserApproved` como estado de proceso. Sin reset entre specs, wagmi auto-conecta en el mount del spec siguiente y el botón "Conectar billetera" ya no aparece. La fixture `two-players.ts` llama `resetBridgeApproval(port)` ANTES de `injectWallet` y de cualquier `page.goto`.

```typescript
// two-players.ts — orden obligatorio
await resetBridgeApproval(BRIDGE_PORT_A);   // 1. reset del sidecar
await interceptWebSocket(context);           // 2. WS hook antes de cargar página
await injectWallet(context, PLAYER_A, BRIDGE_PORT_A); // 3. inyectar provider
const page = await context.newPage();
// NO page.goto aquí — el test navega explícitamente
```

**Gotcha `connectWalletUI` — idempotencia:** la función detecta si la página ya está conectada (presencia de "Desconectar billetera") y retorna sin hacer nada. Sin esto, specs que aterrizan ya-conectados (ej. `05-withdraw`) cuelgan esperando un botón que nunca aparece. Ver `wallet-mock.ts:connectWalletUI` para la implementación con `Promise.race`.

---

## Accesibilidad E2E — Patrones CryptoDuels (WCAG 2.2)

### Reduced motion: emulateMedia

Tests de animaciones (resultado del duelo, transiciones de lobby) deben verificar comportamiento con `prefers-reduced-motion: reduce`. WCAG 2.2 criterio 2.3.3 (AAA) pero recomendado para todos los flujos con animacion:

```typescript
// tests/e2e/accessibility.spec.ts
test('resultado del duelo con reduced motion', async ({ page }) => {
  // Emular preferencia del sistema ANTES de navegar
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/duelo');

  // La animacion de resultado debe ser instantanea o sustituida por texto estatico
  await expect(page.getByTestId('duel-result-animation')).toBeVisible({ timeout: 5_000 });
  // Sin motion: el resultado aparece inmediatamente, no esperar 20s de animacion
  await expect(page.getByTestId('duel-result')).toBeVisible({ timeout: 2_000 });
});

// Cross-ref: accessibility skill Q2 — mismo patron para onboarding y modales
```

**IMPORTANTE**: el test `duel-lifecycle.spec.ts` NO debe usar `emulateMedia({ reducedMotion: 'reduce' })` — la animacion de resultado es parte del flujo completo y su ausencia podria enmascarar bugs de timing VRF. Solo usar en tests de accesibilidad dedicados.

### iOS Safari fix verification — min-h-[100dvh]

CryptoDuels usa `min-h-[100dvh]` en lugar de `h-screen` para evitar el bug de Safari iOS con la barra de URL (viewport height incorrect). Verificar en webkit local o BrowserStack:

```typescript
// tests/e2e/ios-safari.spec.ts
import { test, expect, devices } from '@playwright/test';

// Playwright incluye webkit — valida el fix de viewport sin BrowserStack
test.use({ ...devices['iPhone 15 Pro'] });

test('viewport height fix — min-h-[100dvh] en iOS Safari', async ({ page }) => {
  await page.goto('/');

  const appShell = page.getByTestId('app-shell');
  const boundingBox = await appShell.boundingBox();
  const viewportSize = page.viewportSize();

  expect(boundingBox).not.toBeNull();
  // El shell debe cubrir al menos el 95% del viewport (tolerancia para barras del OS)
  expect(boundingBox!.height).toBeGreaterThanOrEqual(viewportSize!.height * 0.95);
});
```

```typescript
// playwright.config.ts — proyecto separado para webkit
{
  name: 'webkit-ios',
  use: { ...devices['iPhone 15 Pro'] },
  testMatch: '**/ios-safari.spec.ts',
}
```

Para BrowserStack (dispositivo real, opcional): usar `@playwright/test` con `browserstack` provider — mas fiel pero mas lento y requiere cuenta.
