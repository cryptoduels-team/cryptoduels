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
