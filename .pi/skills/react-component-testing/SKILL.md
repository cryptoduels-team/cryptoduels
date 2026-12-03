---
name: react-component-testing
description: >-
  React component testing with Vitest 5.1 + RTL for CryptoDuels. Vitest 5.1:
  --last-failed, --since-last-run, testCase.attempts(), stepFrames,
  vi.waitFor message. Vitest 5: test tags, mockThrow, clearMocks, toMatchTextContent,
  visual regression. jsdom 31.0.0 breaking documented. React 19.3: ViewTransition,
  Fragment Refs. Motion 14: stepFrames. Next.js 16.4.x. Triggers on test component,
  render, userEvent, @testing-library, hook test, QueryClientProvider, fireEvent,
  waitFor, getByRole, renderHook, vitest tags, toMatchScreenshot, RSC,
  --last-failed, --since-last-run, stepFrames. Triggers on test component, render,
  screen, userEvent, @testing-library, hook test, QueryClientProvider, fireEvent,
  waitFor, act, getByRole, findByText, renderHook, vi.mock motion.
scope: frontend
auto_invoke:
  - "Use when relevant: React component testing with Vitest 5.1 + React Testing Library for CryptoDuels Next.js 16.4 App Router"
---

# React Component Testing — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- Se mockea solo el **borde de transporte** (T1): `vi.stubGlobal('fetch', …)` para HTTP — MSW **no** está instalado en `apps/web/package.json` — y `src/test/wagmi-harness.tsx` para la wallet: `WagmiProvider`, connector `mock` y `http()` reales, con las respuestas JSON-RPC guionizadas.
- Prohibido mockear nuestro propio código (`@/wallet/hooks/*`, `@/ws/WebSocketProvider`, `@/shared/lib/*`) y los hooks de wagmi (`useAccount`/`useWriteContract`/`useReadContract`): se renderiza el árbol real de providers y se aserta lo que ve el jugador. El router de framework (`next/navigation`, `next/link`) sí es un borde legítimo.
- Deuda medida (2026-11-17, `rg` sobre 301 archivos de test de `apps/web`): 27 usan `vi.mock('wagmi')`, 10 `vi.mock('viem')`, y solo 2 montan el harness. No es el patrón sancionado: no sumar suites nuevas a esa lista, y el harness documenta en su cabecera las tres trampas (Multicall3, `reconnect()` al montar, cuenta conectada en un efecto).
- Biome 2.6.8 añade reglas de test (`useCalledWith`, `useExpectToHaveBeenCalled*`, `useSpyOn`) en **nursery**, off por defecto — no se activan para obligar aserciones de spy: el criterio sigue siendo el efecto observable ([biome 2.6.8](https://github.com/biomejs/biome/releases/tag/%40biomejs/biome%402.6.8)).
- Se aserta el efecto observable (elemento en pantalla, estado derivado, mensaje al usuario), nunca `expect(spy).toHaveBeenCalled*` como única aserción.
- Cuerpo de 30-45 líneas, DAMP, un comportamiento por test; si un flujo toca dinero o autenticación de punta a punta, su lugar es Playwright, no jsdom.
- Gate: `pnpm test:hygiene`.

> Verificado: 2026-11-24 (último refresh: Vitest 5.1.1, advisory GHSA-82fw-gwwq-j7x9)

## Stack

Versiones **resueltas en `pnpm-lock.yaml`** (2026-11-17), no los rangos de package.json:

- Vitest **5.1.0** (`^5.1.0`), `@testing-library/react` **16.3.3**, `@testing-library/user-event` **14.6.8** (pin exacto), `@testing-library/jest-dom` **7.0.1**, `motion` **14.8.0**, React **19.3.1**, Next **16.4.5**.
- Environment `jsdom` **30.1.3** (pin exacto), `globals: true`, `css: false`.
- Engines que de verdad aplican: jsdom 30.1.3 y 31.x piden `^22.22.2 || ^24.15.0 || >=26.0.0` ([jsdom v30.1.3 package.json](https://github.com/jsdom/jsdom/blob/v30.1.3/package.json)); jest-dom 7 pide `>=22` ([v7.0.1 package.json](https://github.com/testing-library/jest-dom/blob/v7.0.1/package.json)); RTL 16.3.3 pide `>=18`. El repo corre Node **24.21.0** (`engines: 24.x`) ✅ — un 24.14.x **no** arranca la suite.
- `@vitest/coverage-v8` **5.1.0** — V8 provider (no istanbuljs).
- Tailwind **4.x** (pinned), shadcn/ui latest — tokens vía variables CSS, cero hex literals.
- Next.js **16.4.x** App Router + RSC. Motion **14.x** ya instalado — ver §Motion.

## Breaking Changes — jsdom 31.0.0 (CRITICO)

> **jsdom 31.0.0** (2026-11-05, CRITICAL breaking) — [GitHub release](https://github.com/jsdom/jsdom/releases/tag/v31.0.0)

**NO actualizar a jsdom 31 en CryptoDuels aún.** Las siguientes migraciones son necesarias:

1. **Backend de canvas e imágenes**: `canvas` → `@napi-rs/canvas` v1.0.13+. `@napi-rs/canvas` como peer dep, WebP serialization soportado.
2. **CSS parsing, selector matching y computed styles reescritos**: cascade layers, `@nesting`, `@scope`, `@property`, `@font-face`, typed `attr()`, `if()`, `:host`, `::slotted()`, `::part()`, `document.adoptedStyleSheets`. Computed values ahora "live".
3. **HTML/XML parsing asíncrono**: `JSDOM` constructor, `JSDOM.fromURL()`, `JSDOM.fromFile()` pueden retornar documentos PARCIALMENTE parseados. Tests que asumen `document` completo pueden romperse. Workaround: esperar `DOMContentLoaded` o `window.load`.

**Estado 2026-11-17**: latest es **31.0.1** ([release](https://github.com/jsdom/jsdom/releases/tag/v31.0.1)) — mejora lecturas de computed style, sustitución de variables CSS, selector matching y DOM detached, y arregla `tabIndex` inválido. No cambia el veredicto: sigue el pin `jsdom@30.1.3` y haz la migración en un PR propio.

**Por qué hoy no rompe nada**: `css: false` en `vitest.config.mts` significa que jsdom no parsea Tailwind, así que la reescritura del motor CSS de 31 no toca las ~300 suites; el único consumidor de computed styles es `src/test/setup.ts` (`color-scheme: dark`). Al migrar sí habrá que revisar suites que lean `getComputedStyle` sobre `adoptedStyleSheets`/`@scope`/`::part`, y las que monten `JSDOM.fromURL()` tendrán que esperar `DOMContentLoaded`.

Para migrar: instala `@napi-rs/canvas` como devDependency y cambia el pin a `31.0.1` en el mismo PR que verifica la suite completa.

## Motion 14 — ya instalado

> `motion` **14.8.0** resuelto (`^14.8.0` en `apps/web/package.json`); latest **14.14.0** (2026-11-13) — [motion CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)

- El alias `motion/react` → `src/test/__mocks__/motion.tsx` es el único punto de mocking de animación. Corre en jsdom con `css: false`: ninguna suite depende de CSS real ni de frames reales.
- Los minors 14.9–14.14 son features y fixes de animación (`animate` timelines, `useScroll`, `layoutId`); no tocan la superficie que el mock expone (`style`, `useMotionValue`, `useTransform`, `useSpring`). Subir el rango no requiere cambios en tests.
- Si un test necesita avanzar el frameloop, la vía existe desde 14.6.0 (§`stepFrames`), pero el mock actual no la expone: se pide al mock en el PR que la use, no se añade un mock local.

## Vitest 5.1 — Nuevas Features (2026-11-02)

> [v5.1.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) (2026-11-02)

| Feature | Uso en CryptoDuels |
|---------|-------------------|
| `--last-failed` | `vitest run --last-failed` — ejecutar solo tests que fallaron en run anterior (CI flaky guard) |
| `--since-last-run` | `vitest run --since-last-run` — ejecutar tests afectados desde última run (CI incremental) |
| `testCase.attempts()` | Acceder al numero de intentos por caso de test en reporters personalizados |
| `vi.waitFor`/`vi.waitUntil` con `message` | Mensaje en el timeout: `vi.waitFor(() => ..., { message: 'espera X' })`. En 5.1.0 está marcado **experimental** y el repo aún no lo usa |
| fakeTimers para `node:timers` | Fake timers ahora soportan `node:timers` y `node:timers/promise` (no solo `setTimeout`) |
| Temporal.Instant en `vi.setSystemTime()` | Soporte para Temporal.Instant como tiempo base |
| capture aria snapshot en trace view | aria snapshots ahora aparecen en el trace viewer de Playwright |

El uso en CI de `--last-failed` y `--since-last-run` vive en `.pi/skills/writing-tests/SKILL.md`; aquí solo lo que cambia cómo se escribe o se monta un componente test.

> **Seguridad**: [GHSA-82fw-gwwq-j7x9 / CVE-2026-84373](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (medium 5.9) — path traversal vía redirect mock en el dev server de `@vitest/mocker`; fix en 4.1.11 y 5.0.0-rc.2. El repo corre 5.1.x: ya parcheado, sin acción. jsdom no tiene advisory activo para 30.1.3/31.x ([advisories npm](https://api.github.com/advisories?ecosystem=npm&affects=jsdom)).

## `stepFrames` para tests de animación (motion ≥ 14.6.0)

> [motion CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md) — v14.6.0 (2026-10-22): "For tests, synchronously advance frameloop time by `duration`". No está expuesto en `src/test/__mocks__/motion.tsx`; hoy ninguna suite lo usa.

```tsx
// Avanza la animación de una fase completa sin esperar frames reales
test('coin flip lands on heads', async () => {
  render(<CoinFlipCoin />);
  const coin = screen.getByRole('img');
  
  // Iniciar animación
  coin.style.transform = 'rotateY(0deg)';
  await stepFrames(360); // gira una vuelta completa
  
  expect(coin.style.transform).toBe('rotateY(360deg)');
});
```

## React 19.3 — ViewTransition, Fragment Refs, browser()

> [React 19.3.0 release notes](https://github.com/facebook/react/blob/main/CHANGELOG.md) (19.3.0, 2026-09-09); repo resuelve **19.3.1** ([npm dist-tags](https://registry.npmjs.org/react))

- **`<ViewTransition />`**: Transiciones entre states sin re-mount. Para tests RTL: verificar que la transición se ejecuta y no causa re-renders inesperados.
- **Fragment Refs**: `React.createRef()` en fragments para referenciar múltiple children sin wrapper.
- **`browser()` API**: Detectar features del navegador en tests (SSR-safe). Útil en tests donde se simula `isBrowser()`.
- **Transiciones independientes (no encadenadas)**: No-enclosed transitions en React 19.3+ — cada transición es independiente.

## Next.js 16.4.x

> Stable actual: **16.4.5** (pin en `apps/web/package.json`) — [Next.js releases](https://github.com/vercel/next.js/releases)

- Security release v16.4.5: 7 moderate advisories (use cache, Cache Components, Edge cookie exposure, Image Optimization, self-hosted pipelining). CVEs en `next/og` (RCE via GHSA-vcvr-r3jv-pc5j) y SSRF en Image Optimization (LOW — branding estático).
- PPR y Cache Components estables — no cambios en tests RTL.

### React & Next.js

- React **19.3.1** (latest) + **React Compiler 1.0 stable** — NO `useMemo`/`useCallback`/`React.memo` in tests or tested code
- Next.js **16.4.x** (pin **16.4.5**) App Router + RSC + PPR

### Compatibility Matrix

> **Compatibility matrix** (CRITICO para CryptoDuels):
>
> | Package | Version actual (repo) | Ultima estable (ecosistema) | Node ≥ requirement | Match? |
> |---------|---------------|----------------|--------------------|--------|
> | Vitest | **5.1.0** (lockfile; rango `^5.1.0` en los 3 paquetes) | **5.1.1** ([releases](https://github.com/vitest-dev/vitest/releases), 2026-11-17; no existe 5.2 ni 6.0) | 22+ | ⚠️ lockfile un patch detrás — sin breaking, el rango ya lo cubre |
> | jsdom | **30.1.3** (pin exacto) | **31.0.1** | `^22.22.2 \|\| ^24.15.0 \|\| >=26` | ⚠️ 31.x bloqueado por canvas/CSS/parsing (ver arriba) |
> | @testing-library/react | **16.3.3** | **16.3.3** | 18+ | ✅ latest |
> | @testing-library/jest-dom | **7.0.1** | **7.0.1** | 22+ | ✅ latest |
> | @testing-library/user-event | **14.6.8** (pin) | **14.6.12** | 18+ | ⚠️ 4 fixes detrás, sin breaking |
> | motion | **14.8.0** | **14.14.0** | — | ⚠️ minor detrás; `stepFrames` ya disponible |

> **user-event 14.6.9 → 14.6.12** (2026-11-10 → 2026-11-16), solo fixes: `maxlength` en inputs `tel` ([#1342](https://github.com/testing-library/user-event/issues/1342)), seguimiento de `value` en shadow DOM, envío implícito de formularios según spec y `value` string en `number` inputs ([releases](https://github.com/testing-library/user-event/releases)). El pin 14.6.8 sigue sirviendo: ninguna suite usa `tel` ni shadow DOM.

> **@testing-library/react 16.3.3** (2026-08-27): evita el `act()` re-entrant al despachar eventos — reduce los warnings `act(...)` durante `userEvent` dispatch. CryptoDuels actualizado a 16.3.3 (fuente: [RTL v16.3.3 release](https://github.com/testing-library/react-testing-library/releases/tag/v16.3.3), PR [#1468](https://github.com/testing-library/react-testing-library/pull/1468))

### Vitest 5.0.2–5.0.5 — patches ya incluidos

El repo resuelve **vitest 5.1.0** (`pnpm-lock.yaml`), que ya trae los fixes de 5.0.2–5.0.5: `toMatchObject` con asymmetric matchers, spy sobre `Set.prototype.add` sin recursión, `test.fails` que ya no reintenta y enmascara el fallo, y `--repeats` con status aislado por repetición. No se listan uno a uno aquí: el detalle por patch vive en `.pi/skills/vitest-worker-testing/SKILL.md` §5.0.2 y en [vitest releases](https://github.com/vitest-dev/vitest/releases).

### Vitest 5.0.0 — Breaking changes (all audited ✅, migrated 2026-09-15)

All 5.0.0 breaking changes audited and handled during migration (commit db098455):

1. **Node 22 + Vite 6.4+** — ✅ CryptoDuels en Node 24.21.0
2. **`toHaveTextContent` strict exact match** → use `toMatchTextContent` for substring matching
3. **`vi.mock` hoisting: top-level only** — already follows convention ✅
4. **`clearMocks: true` default** — explicitly set to `false` in config (see below) ✅
5. **`vitest list` static parsing** — adopted ✅
6. **Reporters → `.vitest/` directory** — internal, no action needed ✅
7. **`@vitest/runner` inlined** — no direct imports ✅
8. **`@vitest/coverage-v8`** — new coverage provider (not istanbuljs) ✅
9. **`expect.poll` fails when function didn't resolve in time** — timeout behavior change
10. **`webdriverio` package removed**
11. **Remove deprecated entry points** — import paths can change
12. **Remove sequential test/suite options** in favor of concurrent
13. **Benchmark public API rewritten**
14. **Coverage provider switched to `@vitest/coverage-v8`** — ✅ adopted
15. **Async assertions NOT awaited now FAIL** — audited ✅

> **`clearMocks: false`**: Vitest 5 defaults `clearMocks` to `true`, which also clears module-load mock calls (production-leak guard tests assert calls made at import time). CryptoDuels explicitly sets `clearMocks: false` to preserve import-time assertions. See [PR #10613](https://github.com/vitest-dev/vitest/pull/10613) for the default change. 5.0.5: no changes to this behavior.

### React 19 updates

> **React 19.2.7 Server Actions FormData fix** ([#36566](https://github.com/facebook/react/pull/36566)): faltaban entradas de `FormData` en Server Actions desde 19.2.6. Si testeas una Server Action que recibe `FormData`, verifica el payload completo — `formData.get()`/`getAll()` ya devuelven lo que manda el navegador. El repo corre React **19.3.1**, así que el fix está incluido ([React CHANGELOG](https://github.com/facebook/react/blob/main/CHANGELOG.md)).

> **React Compiler compliance**: Do NOT use `useMemo`, `useCallback`, or `React.memo` in test helpers or test wrappers. The compiler handles memoization automatically.

> **`act` in React 19**: Import from `@testing-library/react` or `react` — NOT from `react-dom/test-utils` (deprecated). React 19 downgrades unwrapped-update warnings from `console.error` → `console.warn`. `render`, `renderHook`, and `fireEvent` are already wrapped in `act` by RTL — only use explicit `act()` for imperative state updates inside `renderHook`.

## 1. Setup

### Install

```bash
pnpm add -D vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom @vitest/coverage-v8 jsdom @vitejs/plugin-react
```

### `apps/web/vitest.config.mts`

```ts
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      'motion/react': path.resolve(import.meta.dirname, 'src/test/__mocks__/motion.tsx'),
    },
  },
  test: {
    clearMocks: false,           // preserve import-time mock assertions
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    hookTimeout: 30_000,         // 270 forks × ~1.77 s de spawn ahogan el default de 10 s
    testTimeout: 15_000,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'app/**/*.test.{ts,tsx}', 'src/**/*.test-d.ts'],
    exclude: ['**/*.property.test.{ts,tsx}'],
    css: false,
    env: { NEXT_PUBLIC_MOCK_MODE: 'true' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/', 'dist/', '.next/',
        '**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}',
        '**/*.property.test.{ts,tsx}',
        '**/*-test-harness.{ts,tsx}',
        '**/types.ts', 'src/test/**', 'src/**/*.d.ts',
      ],
      thresholds: {
        statements: 87.76,
        branches: 83.82,
        functions: 88.06,
        lines: 89.38,
      },
    },
  },
});
```

> **env**: además de `NEXT_PUBLIC_MOCK_MODE`, la config real fija `NEXT_PUBLIC_CHAIN_ID`/`USDC_ADDRESS`/`VAULT_ADDRESS` con el par Saigon de `packages/shared/constants/addresses.ts`. Sin ellas las suites pasaban solo porque un `vi.mock` inyectaba las direcciones — una regresión de config no rompía ningún test.

> **GATE-A**: Coverage thresholds are enforced in CI. Baseline: stmts 87.76 / branches 83.82 / funcs 88.06 / lines 89.38. Floors = baseline − 2pp. Floors may only be raised by dedicated PRs, never lowered.

> **Motion mock**: `src/test/__mocks__/motion.tsx` replaces `motion/react` via `resolve.alias`. Strips motion-only props, preserves `style`, exposes `LazyMotion`/`MotionConfig` as data-attributes, provides `useMotionValue`/`useTransform`/`useSpring`. No separate Framer Motion mock boilerplate needed.

### `src/test/setup.ts`

```ts
import '@testing-library/jest-dom/vitest';
```

El entrypoint **`/vitest`** es obligatorio: es el que extiende el `expect` de Vitest y no el de Jest ([jest-dom README → With Vitest](https://github.com/testing-library/jest-dom#with-vitest)).

El setup real además polyfillea lo que jsdom no trae y sin lo cual los primitivos crashean al montar: `window.matchMedia` (queries de hover), `ResizeObserver` (cmdk, Radix Popover/Tooltip/ScrollArea), `Element.prototype.scrollIntoView` (cmdk) y `window.scrollTo` dejando `scrollX`/`scrollY` legibles. Si un test nuevo de un primitivo falla con "X is not defined", el arreglo va en el setup, no en un mock local.

## 2. File Conventions

- Unit: `src/lobby/ui/GameCard.test.tsx` (next to component)
- Integration: `src/wallet/__tests__/deposit-flow.test.tsx` (multi-component)
- Shared test utils: `src/test/render-utils.tsx`
- Motion mock: `src/test/__mocks__/motion.tsx`
- Property tests: `src/**/*.property.test.{ts,tsx}` (excluded from main config, has separate config)
- Multi-test-config setup: `apps/web/vitest.config.mts` (unit), `apps/web/vitest.property.config.mts` (property-based), `apps/worker/vitest.config.ts` (unit), `apps/worker/vitest.integration.config.ts` (integration)

## 3. Basic Patterns

### render + screen

```tsx
import { render, screen } from '@testing-library/react';
import { GameCard } from '@/lobby/ui/GameCard';

it('renders game name and marks active state', () => {
  render(<GameCard game={mockGame} isActive={true} onClick={vi.fn()} />);

  expect(screen.getByRole('button', { name: /cara o cruz/i })).toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### userEvent (prefer over fireEvent)

```tsx
import userEvent from '@testing-library/user-event';

it('selecting a tier updates what the player sees', async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  const { rerender } = render(<TierCard tier={tier} onSelect={onSelect} />);

  await user.click(screen.getByRole('button', { name: /1\.94/i }));

  // el espía por sí solo no es aserción: el padre re-renderiza con la selección
  rerender(<TierCard tier={tier} onSelect={onSelect} isSelected />);
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### Async: findBy / waitFor / toMatchTextContent

```tsx
// findBy = getBy + waitFor — use for elements that appear after async ops
const heading = await screen.findByRole('heading', { name: /saldo/i });

// waitFor for assertions that need polling
await waitFor(() => {
  expect(screen.getByText('100.00')).toBeVisible();
});

// toMatchTextContent for substring matching (Vitest 5+)
// toHaveTextContent requires exact match in Vitest 5
expect(screen.getByRole('heading')).toMatchTextContent(/balance/i);
```

### mockThrow (Vitest 4.1)

```tsx
const sendTx = vi.fn();
sendTx.mockThrowOnce(new Error('User rejected'));
```

### Test tags (Vitest 4.1)

```tsx
describe('lobby', { tags: ['frontend', 'ui'] }, () => {
  test('renders game card', { tags: ['quick'] }, () => {});
  test('filters by tier', { tags: ['ui'] }, () => {});
});

// Run subsets
// vitest run --tags frontend,ui
// vitest run --tags quick
// vitest run --exclude-tags db
```

Una tag no declarada en `test.tags` hace fallar el test antes de arrancar (salvo `strictTags: false`):

```ts
test: {
  tags: [
    { name: 'db', timeout: 60_000 },
    { name: 'flaky', retry: process.env.CI ? 3 : 0 },
  ],
}
```

### aroundEach / aroundAll con `test.extend`

```tsx
const test = baseTest.extend({
  db: async ({}, { onCleanup }) => {
    const db = await createTestDatabase();
    onCleanup(() => db.close());
    return db;
  },
});

test.aroundEach(async (runTest, { db }) => {
  await db.transaction(runTest);
});
```

### detect-async-leaks

Run with `vitest --detect-async-leaks` or `detectAsyncLeaks: true` in config. Catches promises/timers resolving after test ends — critical for WS/timer code.

### --repeats CLI

```bash
vitest run --repeats 5
```

## 4. CryptoDuels Component Examples

### TierCard — selection state

```tsx
it('shows prize pool and fee', () => {
  render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  expect(screen.getByText(/ganar 1\.94/i)).toBeInTheDocument();
});

it('aria-pressed reflects selection', () => {
  const { rerender } = render(<TierCard tier={tier} isSelected={false} onClick={vi.fn()} />);
  rerender(<TierCard tier={tier} isSelected={true} onClick={vi.fn()} />);
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
});
```

### BalanceCard — Link rendering

```tsx
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

it('renders balance and action links', () => {
  render(<BalanceCard balance="50.00" />);
  expect(screen.getByText('50.00')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /depositar/i })).toHaveAttribute('href', '/wallet/deposit');
});
```

## 5. Hook Testing

```tsx
import { renderHook, act } from '@testing-library/react';

it('tracks selected game', () => {
  const { result } = renderHook(() => useGameSelection('coin-flip'));
  expect(result.current.selectedId).toBe('coin-flip');

  act(() => {
    result.current.select('dice');
  });

  expect(result.current.selectedId).toBe('dice');
});

// Async hook
it('loads data asynchronously', async () => {
  const { result } = renderHook(() => useMyAsyncHook(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isLoaded).toBe(true));
});
```

### Harness de hooks con watchers: las tres formas de quedar verde sobre código roto

Cuando el hook abre filtros RPC (`watchContractEvent`, `useWatchContractEvent`) y el test cuenta esas llamadas, el número es la aserción y el harness la puede falsear de tres maneras. Medido en `apps/web/src/queue/useQueueEntry.test.ts` (QE.18, PR #1814):

1. **El cap se fija por debajo del RED baseline observado.** Todo cap o umbral nace del bug puesto: mide cuánto produce el defecto reintroducido a mano y escribe el cap por debajo, con margen; un número escrito antes de medir no puede fallar. Histórico de `apps/web/src/queue/useQueueEntry.test.ts` (QE.18): caps `<10`/`<8` sobre un RED medido de 6/4 — el test viejo pasaba con el bug reintroducido; el fix los apretó a `<=2`/`0`.
2. **El «storm» tiene que re-renderizar el hook, no solo el padre.** Un padre que hace `setTick` y devuelve `children` sin más no re-renderiza nada: el elemento del hijo es referencialmente estable y React hace bailout (`useQueueEntry.test.ts:428-432`). El tick va **arriba** del provider cuyo *value* cambia (el `Wrapper` se re-crea), que es lo que arrastra al hook. Un test que dice «110 renders» y provoca uno es un test que no ejercita el path.
3. **Los retries del transporte real sangran de un test al siguiente.** Con tablas de respuestas a scope de módulo, un `eth_newFilter` sin scriptear en un test anterior deja a viem reintentando con backoff y esas llamadas caen en la ventana del siguiente test (`apps/web/src/queue/useQueueEntry.test.ts`, QE.18). Dos salidas: grace ≥ backoff máximo del transporte real **y** reset de contadores tras el settle, o `retryCount` fijado en el transporte del harness. Los defaults instalados de viem (`retryDelay: 150`, `retryCount: 3`, backoff exponencial) ponen el ultimo retry a ~1050 ms del primer fallo: un grace de 350 ms (como el de QE.18) no cubre los retries tardíos y el cap `<=2` queda sin margen — es fragilidad latente documentada, no robustez; o sube el grace por encima del backoff actual, fija `retryCount: 0` en el transporte del harness, o asume el flake y monitorea. La aserción actual (`gfc >= 2` como liveness) sigue atrapando un watcher muerto aunque el flake aparezca.

## 6. TanStack Query

### Reusable test wrapper (`src/test/render-utils.tsx`)

```tsx
// src/test/render-utils.tsx — el factory NO se reimplementa: es el de producción
import { makeQueryClient } from '@/shared/lib/query-client';

function makeQueryClientTest() {
  return makeQueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function TestProviders({ children }: { children: ReactNode }) {
  const client = makeQueryClientTest(); // un client por test, nunca a nivel de módulo
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function renderWithQuery(ui: React.ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: TestProviders, ...options });
}
```

### Usage

```tsx
it('displays balance from query', async () => {
  renderWithQuery(<BalanceCard balance="42.00" />);
  expect(screen.getByText('42.00')).toBeInTheDocument();
});

// Hook + Query
it('fetches duel history', async () => {
  const { result } = renderHook(() => useDuelHistory(), { wrapper: TestProviders });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toHaveLength(3);
});
```

## 7. Accessibility

```tsx
screen.getByRole('button', { name: /conectar wallet/i });
screen.getByRole('dialog', { name: /depositar usdc/i });
screen.getByRole('status');

expect(element).toBeVisible();
expect(element).toHaveAccessibleName('Depositar');
expect(element).toHaveFocus();
expect(element).toBeDisabled();

// Keyboard navigation
await user.keyboard('{Tab}');
expect(screen.getByRole('button', { name: /depositar/i })).toHaveFocus();
```

### jest-dom 7.0 matchers

```ts
// Multiple element query matchers
expect(screen.container).toContainAnyByRole(['img', 'button']);
expect(screen.getByRole('status')).toContainOneByRole('alert');

// toMatchAriaSnapshot — fixed return value in 5.0.1 (PR #11208)
expect(element).toMatchAriaSnapshot(`
  - button: "Connect Wallet"
    - img
`);
```

## 8. Server Components & Server Actions

| Layer | How to test |
|-------|-------------|
| Async Server Component | Skip — use Playwright E2E |
| Sync Server Component | Render directly with RTL |
| Client children | Extract and test with RTL |
| Data-fetching logic | Test the `async function` directly |
| `'use server'` action | Test as plain async function; mock from client tests |

```tsx
// DON'T: render(<Page />) where Page is async
// DO: test the client child
render(<LobbyContent games={mockGames} onSelect={vi.fn()} />);
```

### Mock next/navigation

```tsx
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/lobby',
  useSearchParams: () => new URLSearchParams(),
}));
```

## Reference material

- [`references/web3-rsc-testing.md`](references/web3-rsc-testing.md) — §9-15: borde wallet (harness vs `vi.mock('wagmi')`), `vi.when`, coverage GATE-A, multi-config, RSC, jsdom engines, visual regression, anti-patterns.
- [`references/react-19-patterns.md`](references/react-19-patterns.md) — `use(promise)`/Suspense en RTL, `onCaughtError`.
- `references/rules.yaml` — reglas machine-checkable que consume `verify-skills`.