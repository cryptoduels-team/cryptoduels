# e2e-testing-patterns — material de referencia

## Component Testing (v1.62 estable)

> Playwright component testing se estabilizo en v1.62 reemplazando `@playwright/experimental-ct-*`. Modelo **stories/galería**: un gallery page servido por el dev server del proyecto expone `window.mount({ story, props })` y `window.unmount()`. Cada named export en `*.story.tsx` es un story. `@playwright/test` incluye `fixtures.mount()` como fixture integrado.

### Configuracion

```typescript
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  projects: [
    {
      name: 'components',
      testDir: './tests/components',
      testMatch: '**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:5173/playwright/gallery/index.html',
        serviceWorkers: 'block',
        reuseContext: true, // speedup: reusa browser context entre tests
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/playwright/gallery/index.html',
    reuseExistingServer: !process.env.CI,
  },
});
```

### Escritura de Stories

Cada story es un named export que envuelve el componente en un escenario especifico (props hardcodeadas, mock data, providers). El story posee todo lo que el componente necesita — el test solo interactua y asierte.

```tsx
// src/components/GameResult.story.tsx
import { useState } from 'react';
import { GameResult } from './GameResult';

// Estado observable via input hidden (pattern record state for assertions)
export const AliceWins = () => {
  const [clicks, setClicks] = useState(0);
  return (
    <>
      <GameResult winner="alice" onRetry={() => setClicks(c => c + 1)} />
      <form hidden>
        <input data-testid="retry-count" readOnly value={String(clicks)} />
      </form>
    </>
  );
};

export const BobWins = () => <GameResult winner="bob" />;
export const Loading = () => <GameResult winner="alice" loading />;

// Con props tipadas desde el test
export const WithAmount = ({ amount = '1.00' }: { amount?: string }) => (
  <GameResult winner="alice" amount={amount} />
);
```

### Escritura de Tests

```tsx
// tests/components/game-result.spec.ts
import { test, expect } from '@playwright/test';

test('displays result for winner', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByText('¡Ganaste!')).toBeVisible();
});

test('records retry click', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await component.getByRole('button', { name: /reintentar/i }).click();
  await expect(component.getByTestId('retry-count')).toHaveValue('1');
});

// Props tipados por el story
test('renders with custom amount', async ({ mount }) => {
  const component = await mount('components/GameResult/WithAmount', { amount: '5.00' });
  await expect(component.getByText('5.00 USDC')).toBeVisible();
});

// update() para transiciones sin remount (state preservado)
test('changes result', async ({ mount }) => {
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByText('¡Ganaste!')).toBeVisible();
  await component.update({ amount: '10.00' });
  await expect(component.getByText('10.00 USDC')).toBeVisible();
});

// multiple states + visual comparison
test('visual regression', async ({ mount }) => {
  await expect(await mount('components/GameResult/AliceWins'))
    .toHaveScreenshot('game-result-alice.webp');
  await expect(await mount('components/GameResult/BobWins'))
    .toHaveScreenshot('game-result-bob.webp');
});

// Network mocking (page.route ANTES de mount)
test('renders error state', async ({ page, mount }) => {
  await page.route('**/api/vrf', route => route.fulfill({ status: 500 }));
  const component = await mount('components/GameResult/AliceWins');
  await expect(component.getByRole('alert')).toContainText('Error');
});
```

### Migracion de `@playwright/experimental-ct-*`

El modelo experimental compilaba JSX inline en el test y lo marshalleaba al browser. El nuevo modelo mueve el scenario a un story export que corre nativamente en el browser:

| experimental-ct-* | Nuevo modelo (stories/galería) |
|---|---|
| `mount(<Button onClick={spy} />)` | Story con estado observable via input hidden; test asierte `toHaveValue()` |
| `mount(<Button title="X" />)` | `mount('Button/Title', { title: 'X' })` (props serializables) |
| `component.update(<Button count={2} />)` | `component.update({ count: 2 })` |
| `beforeMount`/`afterMount` hooks | Body del gallery `window.mount()` o story decorators |
| `ctViteConfig`, `ctPort` | Gone — gallery corre via dev server propio del proyecto |

### Debugging

Abrir la URL del gallery en un browser y llamar `await window.mount({ story: 'components/GameResult/AliceWins' })` desde DevTools — eso es exactamente lo que `mount()` fixture hace. Un story desconocido o error de render rechazan `window.mount()`, que se surfacea como el `mount()` del test tirando con stack real.

## Full Duel Lifecycle E2E Test

> Detailed code, page objects, and troubleshooting: `references/duel-lifecycle-e2e.md`

### Test Scenario

Two browser contexts (Player A + Player B), each with a connected wallet, execute the full duel lifecycle: **deposit USDC -> join queue -> matchmaking -> VRF resolution -> result animation -> balance verification**. This is the single most critical E2E test for CryptoDuels — if this flow breaks, users cannot play.

### `twoPlayers` Fixture

```typescript
// apps/web/e2e-integration/fixtures/two-players.ts (abridged — see the real
// file for the bridge ports and the approval reset)
import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { type TestPlayer, injectWallet } from './wallet-mock';
import { interceptWebSocket } from './ws-interceptor';

type PlayerHandle = { context: BrowserContext; page: Page; player: TestPlayer };

type TwoPlayersFixture = { playerA: PlayerHandle; playerB: PlayerHandle };

export const test = base.extend<TwoPlayersFixture>({
  playerA: async ({ browser }, use) => {
    const context = await browser.newContext();
    await interceptWebSocket(context); // BEFORE any page exists/navigates
    await injectWallet(context, PLAYER_A, BRIDGE_PORT_A);
    const page = await context.newPage();
    // No goto here: tests own navigation (real two-players.ts contract) so
    // they can control when intercept/inject are in place relative to load.
    await use({ context, page, player: PLAYER_A });
    await context.close();
  },
  playerB: async ({ browser }, use) => {
    const context = await browser.newContext();
    await interceptWebSocket(context);
    await injectWallet(context, PLAYER_B, BRIDGE_PORT_B);
    const page = await context.newPage();
    await use({ context, page, player: PLAYER_B });
    await context.close();
  },
});
export { expect } from '@playwright/test';
```

### The Test (illustrative — the repo specs inline their steps; Playwright options like `lock`/`subtitle` are doc-flavor, not repo patterns)

```typescript
// Illustrative spec shape — the real one is apps/web/e2e-integration/03-two-player-match.integration.spec.ts (assertions inline, no page-object layer)
import { test, expect } from './fixtures/two-players';
import { getWsMessages } from './fixtures/ws-interceptor';

test('full duel lifecycle: deposit -> queue -> match -> VRF -> result -> balance',
  { lock: 'mock-vrf' },  // v1.63: prevents concurrent access to MockVRFCoordinator
  async ({ playerA, playerB }) => {
    // 1. Both deposit USDC
    await test.step('Deposit USDC', async () => {
      // deposit via the UI (see the real spec 02/03 steps)
    }, { subtitle: 'Both players', params: { amount: '10.00', token: 'USDC' } });  // v1.63: structured data

    // page objects are illustrative; the real spec asserts via getByRole directly
    

    // 2. Select same game + tier, join queue
    await test.step('Join queue and match', async () => {
      // select game + tier via getByRole (see the real spec 03)
      await Promise.all([
        playerA.page.getByRole('button', { name: /buscar oponente/i }).click(),
        playerB.page.getByRole('button', { name: /buscar oponente/i }).click(),
      ]);
      // waitForURL('**/matchmaking**') in both pages + the searching heading
    }, { subtitle: 'Cara o cruz / 1 USDC', params: { game: 'coinflip', tier: '1000000' } });  // v1.63

    // 3. VRF resolution + result animation
    await test.step('VRF resolution and result', async () => {
      // Result: the duel view asserts the winner/loser text via getByText —
      // see the real spec's result step
    }, { subtitle: 'MockVRFCoordinator', params: { mockVrf: true } });  // v1.63

    // 4. Balance verification (winner ~+0.96, loser -1, total = 20 - 0.04 fee)
    await test.step('Balance verification', async () => {
      // balances read from the wallet page (see the real spec 04 — it asserts
      // via the rendered BalanceCard text)
      expect(parseFloat(balA) + parseFloat(balB)).toBeCloseTo(20 - 0.04, 2);
    }, { subtitle: 'Fee invariant check', params: { expectedTotal: '19.96' } });  // v1.63

    // 5. WS protocol correctness
    await test.step('WebSocket protocol', async () => {
      const msgs = getWsMessages(playerA.context);
      // assertDuelWSProtocol: doc-side helper in duel-lifecycle-e2e.md — the
      // real specs inline their protocol assertions.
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

Trace WS frames with CDP: `interceptWebSocket(context)` once per `BrowserContext`, before any `page.goto()` — a `page.addInitScript()` hook on the native `WebSocket` constructor only sees the observed document's realm (a reconnected socket is invisible to it), and `CDPSession.send` has no `sessionId` routing so child targets stay out of reach. Read the frames Node-side via `getWsMessages(context)` / `waitForWsMessage(context, …)`. Then assert the expected protocol sequence:

```
sent: queue:join -> received: match:found -> received: duel:resolved
```

(Real wire types — `packages/shared/src/types/message-server.ts`. There is no `vrf_result` WS message: the VRF callback is a worker/contract event.)

See `references/duel-lifecycle-e2e.md` for the full `interceptWebSocket()` / `getWsMessages()` / `assertDuelWSProtocol()` implementations.

### Assertions at Each Phase

| Phase | Assertion | Timeout |
|-------|-----------|---------|
| Wallet connect | `wallet-connected` testId visible | 10s |
| Deposit | Toast "depósito confirmado" visible, balance updated | 30s (on-chain tx) |
| Join queue | Matchmaking spinner visible | 2s |
| Matchmaking | "Oponente encontrado" text visible | 15s |
| VRF result | Result animation visible, result text appears | 20s (testnet VRF) |
| Balance | Winner ~+0.96 USDC, loser -1 USDC | 15s |
| WS protocol | 3 messages in chronological order (`queue:join` → `match:found` → `duel:resolved`) | Instant (post-hoc) |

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
| Intercepting WS after page load | Misses the initial connection messages | `interceptWebSocket(context)` in the fixture, BEFORE any `page.goto()` |
| **v1.63**: Multiple tests sharing MockVRFCoordinator without lock | Concurrent access corrupts VRF state | `test('...', { lock: 'mock-vrf' }, ...)` en todos los tests que lo usen |


## Wallet E2E & Accesibilidad (CryptoDuels)

> Patrones de wallet mock (Tanto Widget custom provider via `page.addInitScript`, Synpress vs wallet-mock tabla, iOS Safari `min-h-[100dvh]` webkit check, reduced motion `page.emulateMedia`): `references/anti-flaky-patterns-2026.md § Wallet E2E`
> **NOTA FP**: El callback `use` de Playwright fixtures NO es el hook `use()` de React 19 — son conceptos distintos. Ver `react-doctor` skill si hay confusión.

### v1.63: dialogclosed event para wallet dialogs

```typescript
// Escuchar cuando un dialog de wallet es cerrado (approve/reject)
page.on('dialogclosed', (dialog) => {
  // dialog.type() = 'confirm' | 'alert' | 'prompt' | 'beforeunload'
  // dialog.message() = texto del dialog
  // dialog.defaultValue() = valor por defecto (solo prompt)
  console.log(`Wallet dialog closed: ${dialog.type()} - ${dialog.message()}`);
});

// CryptoDuels: Tanto Widget abre dialog para approve USDC
// Usar dialogclosed para detectar cuando el user cierra sin approbar
await page.getByRole('button', { name: 'Approve' }).click();
await expect(page.getByText('Depósito confirmado')).toBeVisible({ timeout: 30_000 });
```

## Anti-Flaky Patterns 2026 (resumen)

> Detalle completo + ejemplos de CryptoDuels (mock RPC viem, screencast con overlays, browser.bind, HAR, wallet mocks, iOS Safari): `references/anti-flaky-patterns-2026.md`

| Patron 2026 | Por que importa | One-liner |
|-------------|-----------------|-----------|
| **v1.63 Test locks** | MockVRFCoordinator es shared resource — 2 tests concurrently lo rompen | `test('duel A', { lock: 'mock-vrf' }, async () => {...})` |
| Regla del 5-10 | Test que pasa 1 vez NO es estable | `pnpm --filter web exec playwright test x.spec.ts --repeat-each=10 --max-failures=1` |
| `trace: 'retain-on-failure'` (CI) / `off` (local) | `on-all-retries` solo recomendado en `duel-lifecycle.spec.ts` y `withdraw.spec.ts` (VRF + on-chain reads). El resto ya corre sin trace en local y con trace del fallo en CI |
| Fixtures JSON versionados | Mock + codigo en el mismo PR cuando cambia API | Externos al test, NO inline |
| `route.continue()` fallback | Unmatched request cuelga 30s sin error util | SIEMPRE: `if (...) fulfill else continue` |
| `serviceWorkers: 'block'` | Serwist (PWA CryptoDuels) intercepta antes que `page.route()` | `browser.newContext({ serviceWorkers: 'block' })` |
| HAR files | Escenarios complejos WS + REST | `page.routeFromHAR('./recordings/x.har')` |
| Mock drift monitor | Mocks divergen del chain real con el tiempo | 1 vez/semana correr subset E2E contra Saigon |

### v1.59 highlights aplicables a CryptoDuels

- `pnpm --filter web exec playwright test duel-lifecycle --debug=cli` — agente Claude Code ataca tests fallidos
- `pnpm --filter web exec playwright init-agents --loop=claude` — genera agent files para Claude
- `page.screencast.start()` + `showOverlay({ html })` — video receipts con chapter titles para PRs del flow connect→deposit→duel→withdraw
- `browser.bind('session-name')` — multi-agente debugging compartiendo el mismo navegador

### CryptoDuels — Reglas no-tx en CI (CRITICO)

1. **NEVER** correr E2E contra mainnet Ronin. Solo Saigon o mock RPC (`apps/web/e2e/fixtures/ronin-rpc.ts`).
2. **NEVER** wallets con fondos reales en CI. Generar ephemeras desde seed conocido.
3. **MockVRFCoordinator** desplegado en Saigon es la unica forma sana del flujo completo (real VRF: 3-12s rompe CI).
4. **WS interceptor antes de `page.goto()`** + `serviceWorkers: 'block'` — Serwist precachea y rompe la 1ra conexion WS.
5. **trace `on-all-retries` solo** en flujos con VRF + on-chain reads. Resto: `retain-on-failure` en CI / `off` en local (config del repo).
6. **`retryStrategy: 'isolated'`** en `testConfig` para `duel-lifecycle` — retries VRF en un worker unico, no compiten por mock.
7. **WebP screenshots** — usar `.webp` como extension del nombre en `toHaveScreenshot()` para reducir CI storage. Misma API, 40-60% menos disk. `page.screenshot()` acepta `type: 'webp'` con calidad configurable.
8. **`locator.waitForFunction()`** en lugar de `waitForTimeout()` para Framer Motion animations — esperar paint frame, no delay arbitrario.
9. **AbortSignal en assertions on-chain** — timeout programatico para wallet modals donde el user puede cerrar. `AbortSignal.timeout(5_000)` permite cancelar mientras sigue retrying. ⚠️ NO deshabilita el timeout por defecto — pasar `timeout: 0` para deshabilitarlo.
10. **v1.63: Test locks** — todos los tests que acceden a MockVRFCoordinator deben declarar `{ lock: 'mock-vrf' }` para prevenir acceso concurrente. `test.describe()` acepta `lock` para grupos enteros.
